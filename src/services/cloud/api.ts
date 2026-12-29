import {
  changesSchema, workspaceSchema, type BoardSummary, type Changes, type GrantableRole, type Member, type Push, type User, type VersionInfo, type Workspace,
} from './contract';
import { parseBoard, serializeBoard, type BoardFile } from '@/engine/serialization/schema';

/** The server refused; `message` is written for people. */
export class CloudError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
/** The server could not be reached. */
export class OfflineError extends Error {
  constructor() {
    super('InkFlow could not reach the server. Check your connection and try again.');
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Typed client for the InkFlow server. */
export class CloudApi {
  constructor(private readonly send: typeof fetch = (input, init) => fetch(input, init), private readonly base = '') {}

  private async request(method: Method, path: string, body?: unknown): Promise<Response> {
    const binary = body instanceof Blob;
    let response: Response;
    try {
      response = await this.send(`${this.base}/api/${path}`, {
        method, credentials: 'same-origin', body: body === undefined ? undefined : binary ? body : JSON.stringify(body),
        headers: body === undefined ? undefined : { 'content-type': binary ? 'application/octet-stream' : 'application/json' },
      });
    } catch {
      throw new OfflineError();
    }
    if (response.ok) return response;
    // A proxy in front of a stopped server answers for it.
    if (response.status >= 502 && response.status <= 504) throw new OfflineError();
    const problem = await response.json().catch(() => null) as { message?: string } | null;
    throw new CloudError(response.status, problem?.message ?? 'The server gave an unexpected answer.');
  }

  private async json<T>(method: Method, path: string, body?: unknown): Promise<T> {
    const response = await this.request(method, path, body);
    // Static hosting answers every address with the app itself.
    if (!response.headers.get('content-type')?.includes('application/json')) throw new OfflineError();
    return await response.json() as T;
  }

  session = async (): Promise<User | null> => (await this.json<{ user: User | null }>('GET', 'session')).user;
  signUp = async (input: { name: string; email: string; password: string }): Promise<User> => (await this.json<{ user: User }>('POST', 'auth/sign-up', input)).user;
  signIn = async (input: { email: string; password: string }): Promise<User> => (await this.json<{ user: User }>('POST', 'auth/sign-in', input)).user;
  signOut = (): Promise<unknown> => this.request('POST', 'auth/sign-out');
  rename = async (name: string): Promise<User> => (await this.json<{ user: User }>('PATCH', 'me', { name })).user;
  changePassword = (current: string, next: string): Promise<unknown> => this.request('POST', 'me/password', { current, next });
  deleteAccount = (password: string): Promise<unknown> => this.request('DELETE', 'me', { password });

  workspace = async (): Promise<Workspace> => workspaceSchema.parse(await this.json('GET', 'workspace'));
  putFolder = (id: string, name: string): Promise<unknown> => this.request('PUT', `folders/${id}`, { name });
  deleteFolder = (id: string): Promise<unknown> => this.request('DELETE', `folders/${id}`);

  createBoard = (board: Pick<BoardSummary, 'id' | 'name' | 'background' | 'createdAt' | 'updatedAt'>): Promise<unknown> => this.request('POST', 'boards', board);
  updateBoard = (id: string, state: Partial<Pick<BoardSummary, 'favorite' | 'folderId' | 'lastOpenedAt' | 'deletedAt'>>): Promise<unknown> => this.request('PATCH', `boards/${id}`, state);
  deleteBoard = (id: string): Promise<unknown> => this.request('DELETE', `boards/${id}`);
  leaveBoard = (id: string): Promise<unknown> => this.request('DELETE', `boards/${id}/members/me`);

  pull = async (id: string, since: number): Promise<Changes> => changesSchema.parse(await this.json('GET', `boards/${id}/changes?since=${since}`));
  push = async (id: string, push: Push): Promise<Changes> => changesSchema.parse(await this.json('POST', `boards/${id}/changes`, push));
  putAsset = (boardId: string, id: string, blob: Blob): Promise<unknown> => this.request('PUT', `boards/${boardId}/assets/${id}`, blob);
  async getAsset(boardId: string, id: string): Promise<Blob | null> {
    try {
      return await (await this.request('GET', `boards/${boardId}/assets/${id}`)).blob();
    } catch (error) {
      if (error instanceof CloudError && error.status < 500) return null;
      throw error;
    }
  }

  members = async (id: string): Promise<Member[]> => (await this.json<{ members: Member[] }>('GET', `boards/${id}/members`)).members;
  invite = (id: string, email: string, role: GrantableRole): Promise<unknown> => this.request('POST', `boards/${id}/members`, { email, role });
  setRole = (id: string, userId: string, role: GrantableRole): Promise<unknown> => this.request('PATCH', `boards/${id}/members/${userId}`, { role });
  removeMember = (id: string, userId: string): Promise<unknown> => this.request('DELETE', `boards/${id}/members/${userId}`);

  versions = async (id: string): Promise<VersionInfo[]> => (await this.json<{ versions: VersionInfo[] }>('GET', `boards/${id}/versions`)).versions;
  saveVersion = (id: string, name: string): Promise<unknown> => this.request('POST', `boards/${id}/versions`, { name });
  restoreVersion = (id: string, version: string): Promise<unknown> => this.request('POST', `boards/${id}/versions/${version}/restore`);
  /** Old versions may use an older document format, so they are read like files. */
  version = async (id: string, version: string): Promise<BoardFile> => parseBoard(serializeBoard(await this.json<BoardFile>('GET', `boards/${id}/versions/${version}`)));
}
