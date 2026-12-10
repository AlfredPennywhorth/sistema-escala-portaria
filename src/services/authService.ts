import { supabase } from '../lib/supabase';
import { obterNeonAuthClient } from '../lib/neonAuthOnly';
import { isWorkerApiEnabled, workerRequest } from '../lib/workerApi';
import type { AuthUser, UsuarioPerfil, PerfilUsuario } from '../types/auth';
import type { ServiceResult } from '../types/auth';

export async function obterSessaoAtual(): Promise<ServiceResult<import('@supabase/supabase-js').Session | null>> {
  if (isWorkerApiEnabled()) {
    try {
      const { data, error } = await obterNeonAuthClient().getSession();
      if (error) return { data: null, error: error.message };
      return {
        data: (data.session as unknown as import('@supabase/supabase-js').Session | null) ?? null,
        error: null,
      };
    } catch {
      return { data: null, error: 'Erro ao obter sessão' };
    }
  }

  try {
    const { data, error } = await supabase.auth.getSession();

    if (error) {
      return { data: null, error: error.message };
    }

    return { data: data.session, error: null };
  } catch {
    return { data: null, error: 'Erro ao obter sessão' };
  }
}

export async function obterUsuarioAtual(): Promise<ServiceResult<AuthUser | null>> {
  if (isWorkerApiEnabled()) {
    try {
      const { data, error } = await obterNeonAuthClient().getUser();
      if (error) return { data: null, error: error.message };
      if (!data.user) return { data: null, error: null };
      return {
        data: {
          id: data.user.id,
          email: data.user.email ?? '',
          email_confirmed_at: data.user.email_confirmed_at ?? null,
          created_at: data.user.created_at ?? new Date().toISOString(),
          updated_at: data.user.updated_at ?? new Date().toISOString(),
        },
        error: null,
      };
    } catch {
      return { data: null, error: 'Erro ao obter usuário' };
    }
  }

  try {
    const { data, error } = await supabase.auth.getUser();

    if (error) {
      return { data: null, error: error.message };
    }

    if (!data.user) {
      return { data: null, error: null };
    }

    const authUser: AuthUser = {
      id: data.user.id,
      email: data.user.email ?? '',
      email_confirmed_at: data.user.email_confirmed_at ?? null,
      created_at: data.user.created_at ?? new Date().toISOString(),
      updated_at: data.user.updated_at ?? new Date().toISOString(),
    };

    return { data: authUser, error: null };
  } catch {
    return { data: null, error: 'Erro ao obter usuário' };
  }
}

export async function loginComEmailSenha(email: string, senha: string): Promise<ServiceResult<AuthUser>> {
  if (!email || email.trim() === '') {
    return { data: null, error: 'Email é obrigatório' };
  }

  if (!senha || senha.length < 6) {
    return { data: null, error: 'Senha deve ter pelo menos 6 caracteres' };
  }

  if (isWorkerApiEnabled()) {
    try {
      const { data, error } = await obterNeonAuthClient().signInWithPassword({
        email: email.trim(),
        password: senha,
      });
      if (error) return { data: null, error: error.message };
      if (!data.user) return { data: null, error: 'Falha ao fazer login' };
      return {
        data: {
          id: data.user.id,
          email: data.user.email ?? '',
          email_confirmed_at: data.user.email_confirmed_at ?? null,
          created_at: data.user.created_at ?? new Date().toISOString(),
          updated_at: data.user.updated_at ?? new Date().toISOString(),
        },
        error: null,
      };
    } catch {
      return { data: null, error: 'Erro ao fazer login' };
    }
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: senha,
    });

    if (error) {
      return { data: null, error: error.message };
    }

    if (!data.user) {
      return { data: null, error: 'Falha ao fazer login' };
    }

    const authUser: AuthUser = {
      id: data.user.id,
      email: data.user.email ?? '',
      email_confirmed_at: data.user.email_confirmed_at ?? null,
      created_at: data.user.created_at ?? new Date().toISOString(),
      updated_at: data.user.updated_at ?? new Date().toISOString(),
    };

    return { data: authUser, error: null };
  } catch {
    return { data: null, error: 'Erro ao fazer login' };
  }
}

export async function logout(): Promise<ServiceResult<null>> {
  if (isWorkerApiEnabled()) {
    try {
      const { error } = await obterNeonAuthClient().signOut();
      return { data: null, error: error?.message ?? null };
    } catch {
      return { data: null, error: 'Erro ao fazer logout' };
    }
  }

  try {
    const { error } = await supabase.auth.signOut();

    if (error) {
      return { data: null, error: error.message };
    }

    return { data: null, error: null };
  } catch {
    return { data: null, error: 'Erro ao fazer logout' };
  }
}

export async function enviarMagicLink(email: string, redirectTo?: string): Promise<ServiceResult<null>> {
  if (!email || email.trim() === '') {
    return { data: null, error: 'Email é obrigatório' };
  }

  if (isWorkerApiEnabled()) {
    try {
      const { error } = await obterNeonAuthClient().signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: redirectTo || window.location.origin,
        },
      });
      if (error) return { data: null, error: error.message };
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'Erro ao enviar código de acesso' };
    }
  }

  try {
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: redirectTo || window.location.origin,
      },
    });

    if (error) {
      return { data: null, error: error.message };
    }

    return { data: null, error: null };
  } catch {
    return { data: null, error: 'Erro ao enviar magic link' };
  }
}

export async function confirmarCodigoOtp(email: string, codigo: string): Promise<ServiceResult<null>> {
  if (!email || email.trim() === '') {
    return { data: null, error: 'Email é obrigatório' };
  }
  const codigoLimpo = codigo.trim();
  if (!codigoLimpo) {
    return { data: null, error: 'Informe o código recebido por email' };
  }

  if (isWorkerApiEnabled()) {
    if (!/^\d{6}$/.test(codigoLimpo)) {
      return { data: null, error: 'O código de acesso deve conter exatamente 6 dígitos numéricos' };
    }
    try {
      const { error } = await obterNeonAuthClient().verifyOtp({
        email: email.trim(),
        token: codigoLimpo,
        type: 'email',
      });
      if (error) return { data: null, error: error.message };
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'Erro ao validar código de acesso' };
    }
  }

  try {
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: codigo.trim(),
      type: 'email',
    });
    if (error) return { data: null, error: error.message };
    return { data: null, error: null };
  } catch {
    return { data: null, error: 'Erro ao validar código de acesso' };
  }
}

export async function cadastrarComEmailSenha(email: string, senha: string): Promise<ServiceResult<AuthUser>> {
  if (!email || email.trim() === '') {
    return { data: null, error: 'Email é obrigatório' };
  }

  if (!senha || senha.length < 6) {
    return { data: null, error: 'Senha deve ter pelo menos 6 caracteres' };
  }

  if (isWorkerApiEnabled()) {
    try {
      const { data, error } = await obterNeonAuthClient().signUp({
        email: email.trim(),
        password: senha,
      });
      if (error) return { data: null, error: error.message };
      if (!data.user) return { data: null, error: 'Falha ao criar conta' };
      return {
        data: {
          id: data.user.id,
          email: data.user.email ?? '',
          email_confirmed_at: data.user.email_confirmed_at ?? null,
          created_at: data.user.created_at ?? new Date().toISOString(),
          updated_at: data.user.updated_at ?? new Date().toISOString(),
        },
        error: null,
      };
    } catch {
      return { data: null, error: 'Erro ao cadastrar' };
    }
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password: senha,
    });

    if (error) {
      return { data: null, error: error.message };
    }

    if (!data.user) {
      return { data: null, error: 'Falha ao criar conta' };
    }

    const authUser: AuthUser = {
      id: data.user.id,
      email: data.user.email ?? '',
      email_confirmed_at: data.user.email_confirmed_at ?? null,
      created_at: data.user.created_at ?? new Date().toISOString(),
      updated_at: data.user.updated_at ?? new Date().toISOString(),
    };

    return { data: authUser, error: null };
  } catch {
    return { data: null, error: 'Erro ao cadastrar' };
  }
}

export async function recuperarSenha(email: string, redirectTo?: string): Promise<ServiceResult<null>> {
  if (!email || email.trim() === '') {
    return { data: null, error: 'Email é obrigatório' };
  }

  if (isWorkerApiEnabled()) {
    try {
      const { error } = await obterNeonAuthClient().resetPasswordForEmail(email.trim(), {
        redirectTo: redirectTo || window.location.origin,
      });
      if (error) return { data: null, error: error.message };
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'Erro ao solicitar recuperação' };
    }
  }

  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: redirectTo || window.location.origin,
    });

    if (error) {
      return { data: null, error: error.message };
    }

    return { data: null, error: null };
  } catch {
    return { data: null, error: 'Erro ao solicitar recuperação' };
  }
}

export async function redefinirSenhaComToken(
  novaSenha: string,
  token: string,
): Promise<ServiceResult<null>> {
  if (!novaSenha || novaSenha.length < 6) {
    return { data: null, error: 'A nova senha deve ter pelo menos 6 caracteres' };
  }
  if (!token || token.trim() === '') {
    return { data: null, error: 'Token de recuperação inválido ou ausente' };
  }

  const authUrl = import.meta.env.VITE_NEON_AUTH_URL;
  if (!authUrl) {
    return { data: null, error: 'Serviço de autenticação não configurado' };
  }

  try {
    const endpoint = `${authUrl.replace(/\/+$/, '')}/reset-password`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        newPassword: novaSenha,
        token: token.trim(),
      }),
    });

    const payload = (await response.json().catch(() => null)) as
      | { message?: string; error?: string }
      | null;

    if (!response.ok) {
      return {
        data: null,
        error: payload?.message || payload?.error || 'Link de recuperação inválido ou expirado. Solicite um novo.',
      };
    }

    return { data: null, error: null };
  } catch {
    return { data: null, error: 'Falha ao conectar ao serviço de redefinição de senha' };
  }
}

export async function atualizarSenha(novaSenha: string, token?: string): Promise<ServiceResult<null>> {
  if (!novaSenha || novaSenha.length < 6) {
    return { data: null, error: 'A nova senha deve ter pelo menos 6 caracteres' };
  }

  if (isWorkerApiEnabled()) {
    if (token && token.trim()) {
      return redefinirSenhaComToken(novaSenha, token);
    }
    try {
      const { error } = await obterNeonAuthClient().updateUser({ password: novaSenha });
      if (error) return { data: null, error: error.message };
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'Erro ao atualizar senha' };
    }
  }

  try {
    const { error } = await supabase.auth.updateUser({ password: novaSenha });

    if (error) {
      return { data: null, error: error.message };
    }

    return { data: null, error: null };
  } catch {
    return { data: null, error: 'Erro ao atualizar senha' };
  }
}

export async function obterPerfilUsuarioAtual(): Promise<ServiceResult<UsuarioPerfil | null>> {
  if (isWorkerApiEnabled()) {
    const user = await obterUsuarioAtual();
    if (user.error) return { data: null, error: user.error };
    if (!user.data) return { data: null, error: null };
    const me = await workerRequest<{ perfil: UsuarioPerfil | null }>('/api/me');
    if (me.error) return { data: null, error: me.error };
    return { data: me.data?.perfil ?? null, error: null };
  }

  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

    if (sessionError) {
      return { data: null, error: sessionError.message };
    }

    if (!sessionData.session?.user) {
      return { data: null, error: null };
    }

    const userId = sessionData.session.user.id;

    const { data, error } = await supabase
      .from('usuarios_auxiliares')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      return { data: null, error: error.message };
    }

    return { data: data as UsuarioPerfil | null, error: null };
  } catch {
    return { data: null, error: 'Erro ao obter perfil do usuário' };
  }
}

export async function verificarSeAdmin(): Promise<ServiceResult<boolean>> {
  const result = await obterPerfilUsuarioAtual();

  if (result.error) {
    return { data: null, error: result.error };
  }

  return { data: result.data?.perfil === 'admin', error: null };
}

export async function verificarSeAuxiliar(): Promise<ServiceResult<boolean>> {
  const result = await obterPerfilUsuarioAtual();

  if (result.error) {
    return { data: null, error: result.error };
  }

  return { data: result.data?.perfil === 'auxiliar', error: null };
}

export async function verificarSeCoordenadora(): Promise<ServiceResult<boolean>> {
  const result = await obterPerfilUsuarioAtual();

  if (result.error) {
    return { data: null, error: result.error };
  }

  return { data: result.data?.perfil === 'coordenadora', error: null };
}

export function obterPerfilTexto(perfil: PerfilUsuario | null | undefined): string {
  switch (perfil) {
    case 'admin':
      return 'Administrador';
    case 'coordenadora':
      return 'Coordenadora';
    case 'auxiliar':
      return 'Auxiliar';
    default:
      return 'Não definido';
  }
}