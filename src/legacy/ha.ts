// Structural subset of HA frontend API needed by GraphEntry; no runtime HA dependency.
export interface HassEntity {
  entity_id?: string;
  state: string;
  attributes: Record<string, any>;
  last_changed: string;
  last_updated: string;
}
export interface HomeAssistant {
  states: Record<string,HassEntity>;
  callApi<T>(method: 'GET', path: string): Promise<T>;
  callWS<T>(message: Record<string,unknown>): Promise<T>;
}
