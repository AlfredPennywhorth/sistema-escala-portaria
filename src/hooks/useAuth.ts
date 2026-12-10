import { useState, useEffect, useCallback } from 'react';
import type { AuthUser, UsuarioPerfil } from '../types/auth';
import * as authService from '../services/authService';
import { supabase } from '../lib/supabase';
import { obterNeonAuthClient } from '../lib/neonAuthOnly';
import { isWorkerApiEnabled } from '../lib/workerApi';

interface UseAuthReturn {
  usuario: AuthUser | null;
  perfil: UsuarioPerfil | null;
  loading: boolean;
  isAdmin: boolean;
  isAuxiliar: boolean;
  isCoordenadora: boolean;
  login: (email: string, senha: string) => Promise<{ error: string | null }>;
  logout: () => Promise<{ error: string | null }>;
  enviarMagicLink: (email: string) => Promise<{ error: string | null }>;
  confirmarCodigoOtp: (email: string, codigo: string) => Promise<{ error: string | null }>;
  cadastrar: (email: string, senha: string) => Promise<{ error: string | null }>;
  recuperarSenha: (email: string) => Promise<{ error: string | null }>;
  atualizarSenha: (novaSenha: string) => Promise<{ error: string | null }>;
  recarregar: () => Promise<void>;
}

export function useAuth(): UseAuthReturn {
  const [usuario, setUsuario] = useState<AuthUser | null>(null);
  const [perfil, setPerfil] = useState<UsuarioPerfil | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isAuxiliar, setIsAuxiliar] = useState(false);
  const [isCoordenadora, setIsCoordenadora] = useState(false);

  const atualizarEstados = useCallback((user: AuthUser | null, perfilData: UsuarioPerfil | null) => {
    setUsuario(user);
    setPerfil(perfilData);
    setIsAdmin(user !== null && perfilData?.perfil === 'admin');
    setIsAuxiliar(user !== null && perfilData?.perfil === 'auxiliar');
    setIsCoordenadora(user !== null && perfilData?.perfil === 'coordenadora');
    setLoading(false);
  }, []);

  const carregarSessao = useCallback(async () => {
    try {
      const [sessaoResult, perfilResult] = await Promise.all([
        authService.obterUsuarioAtual(),
        authService.obterPerfilUsuarioAtual(),
      ]);

      if (sessaoResult.error || perfilResult.error) {
        atualizarEstados(null, null);
      } else {
        atualizarEstados(sessaoResult.data, perfilResult.data);
      }
    } catch {
      atualizarEstados(null, null);
    }
  }, [atualizarEstados]);

  useEffect(() => {
    let mounted = true;
    const timeout = setTimeout(() => {
      if (mounted) {
        setLoading(false);
      }
    }, 10000);
    
    const init = async () => {
      await carregarSessao();
    };
    
    init();
    
    const authListener = isWorkerApiEnabled()
      ? obterNeonAuthClient().onAuthStateChange(() => {
          clearTimeout(timeout);
          if (mounted) {
            carregarSessao();
          }
        })
      : supabase.auth.onAuthStateChange(() => {
          clearTimeout(timeout);
          if (mounted) {
            carregarSessao();
          }
        });
    const { data: { subscription } } = authListener;

    return () => {
      mounted = false;
      clearTimeout(timeout);
      subscription.unsubscribe();
    };
  }, [carregarSessao]);

  const login = useCallback(async (email: string, senha: string) => {
    const result = await authService.loginComEmailSenha(email, senha);
    if (!result.error && result.data) {
      await carregarSessao();
    }
    return { error: result.error };
  }, [carregarSessao]);

  const logout = useCallback(async () => {
    const result = await authService.logout();
    if (!result.error) {
      atualizarEstados(null, null);
    }
    return { error: result.error };
  }, [atualizarEstados]);

  const enviarMagicLink = useCallback(async (email: string) => {
    const result = await authService.enviarMagicLink(email);
    return { error: result.error };
  }, []);

  const confirmarCodigoOtp = useCallback(async (email: string, codigo: string) => {
    const result = await authService.confirmarCodigoOtp(email, codigo);
    if (!result.error) {
      await carregarSessao();
    }
    return { error: result.error };
  }, [carregarSessao]);

  const cadastrar = useCallback(async (email: string, senha: string) => {
    const result = await authService.cadastrarComEmailSenha(email, senha);
    return { error: result.error };
  }, []);

  const recuperarSenha = useCallback(async (email: string) => {
    const result = await authService.recuperarSenha(email);
    return { error: result.error };
  }, []);

  const atualizarSenha = useCallback(async (novaSenha: string) => {
    const result = await authService.atualizarSenha(novaSenha);
    return { error: result.error };
  }, []);

  return {
    usuario,
    perfil,
    loading,
    isAdmin,
    isAuxiliar,
    isCoordenadora,
    login,
    logout,
    enviarMagicLink,
    confirmarCodigoOtp,
    cadastrar,
    recuperarSenha,
    atualizarSenha,
    recarregar: carregarSessao,
  };
}