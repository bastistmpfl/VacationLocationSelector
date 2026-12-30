declare module '*.gs' {
  export interface Entry {
    kind: string;
    id: string;
    data: any;
  }
  export interface Store {
    list(groupId: string): Entry[];
    put(groupId: string, kind: string, id: string, data: unknown): void;
    remove(groupId: string, kind: string, id: string): void;
  }
  export function handleRequest(
    store: Store,
    req: Record<string, unknown>,
    env: { uuid(): string; now(): string },
  ): any;
  export function doPost(e: { postData: { contents: string } }): { text: string };
}
