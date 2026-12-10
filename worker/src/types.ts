export type PerfilUsuario = 'admin' | 'coordenadora' | 'auxiliar';

export type StatusRodizio = 'rascunho' | 'publicado' | 'travado' | 'cancelado';

export interface UsuarioPerfil {
  id: string;
  user_id: string;
  auxiliar_id: string | null;
  perfil: PerfilUsuario;
  created_at: string;
}

export interface SessaoAutenticada {
  userId: string;
  perfil: UsuarioPerfil | null;
}

export interface QueryResultRow {
  [column: string]: unknown;
}

export interface SqlClient {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<T[]>;
}

export interface DbAdapter extends SqlClient {
  transaction<T>(fn: (tx: SqlClient) => Promise<T>): Promise<T>;
}
