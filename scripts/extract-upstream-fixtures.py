"""Extract only ApexCharts cards from the pinned upstream YAML fixture.
PyYAML safe loader, with duplicate key reporting (upstream uses last-key-wins).
No HA connections or source mutation. The fixture is trusted upstream MIT data.
"""
import hashlib,json,pathlib,re,sys,yaml
from yaml.nodes import MappingNode,SequenceNode,ScalarNode
source=pathlib.Path('test/fixtures/upstream-v2.2.4/ui-lovelace.yaml').read_bytes()
expected='020731ddf131ad41be86f07cbbefc8ec712edc71'
# Connector text may omit the terminal newline; allow that one normalization only.
candidates=[source,source+b'\n'] if not source.endswith(b'\n') else [source]
def blob_sha(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
raw=next((x for x in candidates if blob_sha(x)==expected),None)
if raw is None:raise SystemExit('Upstream blob integrity mismatch: '+blob_sha(source))
doc=yaml.safe_load(raw)
root=yaml.compose(raw,Loader=yaml.SafeLoader)
cards=[];duplicates=[]
def walk(node,data,path):
    if isinstance(node,MappingNode):
        seen={}
        for k,v in node.value:
            if not isinstance(k,ScalarNode):raise ValueError('Non-scalar mapping key at line '+str(k.start_mark.line+1))
            if k.value in seen:duplicates.append({'path':path+'.'+k.value,'line':k.start_mark.line+1,'previous':seen[k.value].start_mark.line+1})
            seen[k.value]=k
        if isinstance(data,dict) and data.get('type')=='custom:apexcharts-card':
            cards.append({'line':node.start_mark.line+1,'path':path,'config':data})
        last={k.value:v for k,v in node.value}
        if isinstance(data,dict):
            for key,child in last.items():
                if key in data:walk(child,data[key],path+'.'+key)
    elif isinstance(node,SequenceNode) and isinstance(data,list):
        for i,(child,value) in enumerate(zip(node.value,data)):walk(child,value,path+'['+str(i)+']')
walk(root,doc,'dashboard')
if len(cards)!=47:raise SystemExit('Expected 47 cards, found '+str(len(cards)))
pathlib.Path('.compiled').mkdir(exist_ok=True)
pathlib.Path('.compiled/upstream-fixtures.json').write_text(json.dumps({'blob':expected,'cards':cards,'templates':doc.get('apexcharts_card_templates',{}),'duplicates':duplicates},ensure_ascii=False,indent=2))
print('Extracted',len(cards),'upstream cards;',len(duplicates),'duplicate-key warnings')
