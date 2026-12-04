#!/usr/bin/env python3
"""Offline, type-only migration. Dry-run is default. Never writes the input.
Requires PyYAML (compose only; no custom tag execution or HA connection).
"""
import argparse
import collections
import hashlib
import json
import os
import pathlib
import tempfile
import yaml
from yaml.nodes import MappingNode, SequenceNode, ScalarNode

OLD = "custom:apexcharts-card"
NEW = "custom:opencharts-card"
STR = "tag:yaml.org,2002:str"
MAP = "tag:yaml.org,2002:map"
SEQ = "tag:yaml.org,2002:seq"

def digest(data):
    return hashlib.sha256(data).hexdigest()

def analyze(raw):
    source = raw.decode("utf-8")
    roots = list(yaml.compose_all(source, Loader=yaml.SafeLoader))
    if len(roots) != 1 or roots[0] is None:
        raise ValueError("Expected exactly one nonempty YAML/JSON document")
    visits = collections.Counter()
    candidates = []
    warnings = []
    blockers = []
    budget = 100000

    def walk(node, path, ancestors):
        nonlocal budget
        budget -= 1
        if budget < 0:
            raise ValueError("YAML expansion limit exceeded")
        visits[id(node)] += 1
        if id(node) in ancestors:
            blockers.append({"path": path, "reason": "Recursive YAML alias"})
            return
        ancestors = ancestors | {id(node)}
        if node.tag.startswith("!"):
            warnings.append({"path": path, "reason": "Custom YAML tag not resolved: " + node.tag})
            return
        if isinstance(node, MappingNode):
            if node.tag != MAP:
                warnings.append({"path": path, "reason": "Nonstandard mapping tag not resolved"})
                return
            types = [v for k, v in node.value if isinstance(k, ScalarNode) and k.tag == STR and k.value == "type"]
            if len(types) > 1:
                blockers.append({"path": path, "reason": "Duplicate type keys"})
            elif types and isinstance(types[0], ScalarNode) and types[0].tag == STR:
                v = types[0]
                if v.value == OLD:
                    candidates.append((v, path))
                elif v.value != NEW and ("apexcharts-card" in v.value or "$" in v.value or "{{" in v.value):
                    warnings.append({"path": path, "reason": "Dynamic or nonliteral card type not changed"})
            keys = collections.Counter()
            for k, v in node.value:
                key = k.value if isinstance(k, ScalarNode) else "<complex-key>"
                keys[key] += 1
                child = path + "[" + json.dumps(key, ensure_ascii=False) + "]"
                if keys[key] > 1:
                    warnings.append({"path": child, "reason": "Duplicate mapping key preserved"})
                # Do not silently convert templates hidden behind merge keys.
                if k.tag == "tag:yaml.org,2002:merge":
                    warnings.append({"path": child, "reason": "YAML merge key preserved; effective type requires review"})
                walk(k, child + ".<key>", ancestors)
                walk(v, child, ancestors)
        elif isinstance(node, SequenceNode):
            if node.tag != SEQ:
                warnings.append({"path": path, "reason": "Nonstandard sequence tag not resolved"})
                return
            for i, child in enumerate(node.value):
                walk(child, path + "[" + str(i) + "]", ancestors)

    walk(roots[0], "$", set())
    edits = []
    for node, path in candidates:
        lo, hi = node.start_mark.index, node.end_mark.index
        token = source[lo:hi]
        if visits[id(node)] != 1 or token not in (OLD, "'" + OLD + "'", '"' + OLD + '"'):
            blockers.append({"path": path, "reason": "Anchored, aliased or nonliteral type scalar; manual review required"})
            continue
        edits.append((lo, hi, token.replace(OLD, NEW), path, node.start_mark.line + 1))
    # Fail closed: never produce a partial migration when a known ambiguous type exists.
    result = source
    if not blockers:
        for lo, hi, replacement, _, _ in sorted(edits, reverse=True):
            result = result[:lo] + replacement + result[hi:]
    output = result.encode("utf-8")
    report = {
        "source_sha256": digest(raw), "result_sha256": digest(output),
        "status": "blocked" if blockers else "ready",
        "candidate_count": len(candidates),
        "changed": 0 if blockers else len(edits),
        "cards": [{"path": p, "line": line} for _, _, _, p, line in edits],
        "warnings": warnings, "blockers": blockers,
        "scope": "Literal type scalars only; does not validate engine-specific configuration or follow includes."
    }
    return output, report

def write_new_file(path, data):
    # Atomic publication without replacing any existing path, even if it is a symlink.
    path = pathlib.Path(path)
    temp = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".opencharts-", delete=False) as f:
            temp = f.name
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.link(temp, path)
    finally:
        if temp:
            os.unlink(temp)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=pathlib.Path)
    parser.add_argument("--output", type=pathlib.Path, help="Explicit new copy; must not exist")
    args = parser.parse_args()
    try:
        raw = args.source.read_bytes()
        output, report = analyze(raw)
        report["mode"] = "copy" if args.output else "dry-run"
        if args.output and report["status"] == "ready":
            if report["changed"] == 0:
                raise ValueError("No literal legacy cards found; no copy created")
            write_new_file(args.output, output)
            report["copy_created"] = True
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 2 if report["status"] == "blocked" else 0
    except (OSError, UnicodeError, yaml.YAMLError, ValueError) as e:
        print(json.dumps({"status": "error", "error": str(e)}, ensure_ascii=False))
        return 2

if __name__ == "__main__":
    raise SystemExit(main())
