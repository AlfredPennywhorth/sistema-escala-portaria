import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { isWorkerApiEnabled } from '../lib/workerApi';
import { Mail, Lock, Send, Loader2, X, KeyRound } from 'lucide-react';
import clsx from 'clsx';

interface LoginSupabaseProps {
  onClose?: () => void;
  compact?: boolean;
}

function obterTokenRecuperacaoUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const token = new URLSearchParams(window.location.search).get('token');
  return token && token.trim() ? token.trim() : null;
}

export function LoginSupabase({ onClose, compact = false }: LoginSupabaseProps) {
  const usaOtpNeon = isWorkerApiEnabled();
  const [tokenRecuperacao, setTokenRecuperacao] = useState<string | null>(() => obterTokenRecuperacaoUrl());
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [codigoOtp, setCodigoOtp] = useState('');
  const [otpEnviado, setOtpEnviado] = useState(false);
  const [modo, setModo] = useState<'senha' | 'magiclink' | 'cadastro' | 'recuperacao' | 'atualizar'>(() =>
    window.location.hash.includes('type=recovery') || Boolean(obterTokenRecuperacaoUrl()) ? 'atualizar' : 'senha'
  );
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  const { login, enviarMagicLink, confirmarCodigoOtp, cadastrar, recuperarSenha, atualizarSenha } = useAuth();

  // Remove imediatamente o token de recuperação da barra de endereço após copiá-lo para o estado.
  useEffect(() => {
    if (!tokenRecuperacao || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has('token')) return;
    params.delete('token');
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, document.title, nextUrl);
  }, [tokenRecuperacao]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setSucesso(null);
    setCarregando(true);

    try {
      const result = await login(email, senha);

      if (result.error) {
        setErro(result.error);
      } else if (onClose) {
        onClose();
      }
    } finally {
      setCarregando(false);
    }
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setSucesso(null);
    setCarregando(true);

    try {
      if (usaOtpNeon && otpEnviado) {
        if (!/^\d{6}$/.test(codigoOtp.trim())) {
          setErro('Informe o código numérico de 6 dígitos enviado por email.');
          return;
        }
        const result = await confirmarCodigoOtp(email, codigoOtp);
        if (result.error) {
          setErro(result.error);
        } else {
          setCodigoOtp('');
          setOtpEnviado(false);
          if (onClose) onClose();
        }
        return;
      }

      const result = await enviarMagicLink(email);

      if (result.error) {
        setErro(result.error);
      } else if (usaOtpNeon) {
        setOtpEnviado(true);
        setSucesso('Código de 6 dígitos enviado para seu email! Digite o código abaixo para entrar.');
      } else {
        setSucesso('Link de acesso enviado para seu email!');
        setEmail('');
        if (onClose) {
          setTimeout(onClose, 2000);
        }
      }
    } finally {
      setCarregando(false);
    }
  };

  const handleCadastro = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setSucesso(null);
    setCarregando(true);

    try {
      const result = await cadastrar(email, senha);

      if (result.error) {
        setErro(result.error);
      } else {
        setSucesso('Conta criada com sucesso! Verifique seu email se necessário ou faça login.');
        setModo('senha');
      }
    } finally {
      setCarregando(false);
    }
  };

  const handleRecuperacao = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setSucesso(null);
    setCarregando(true);

    try {
      const result = await recuperarSenha(email);

      if (result.error) {
        setErro(result.error);
      } else {
        setSucesso('Instruções de recuperação enviadas para seu email!');
        setTimeout(() => setModo('senha'), 3000);
      }
    } finally {
      setCarregando(false);
    }
  };

  const handleAtualizarSenha = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setSucesso(null);

    if (senha !== confirmarSenha) {
      setErro('As senhas informadas não conferem.');
      return;
    }

    setCarregando(true);

    try {
      const result = await atualizarSenha(senha, tokenRecuperacao ?? undefined);

      if (result.error) {
        setErro(result.error);
      } else {
        setSenha('');
        setConfirmarSenha('');
        setTokenRecuperacao(null);
        if (typeof window !== 'undefined' && (window.location.search.includes('token=') || window.location.hash.includes('type=recovery'))) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
        setSucesso('Senha redefinida com sucesso! Agora você já pode entrar com sua nova senha.');
        setTimeout(() => {
          setModo('senha');
        }, 1800);
      }
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div className={clsx(compact ? "bg-white rounded-xl p-4 shadow-lg" : "min-h-screen flex items-center justify-center bg-gray-100 p-4")}>
      <div className={clsx("w-full max-w-md", compact && "")}>
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-xl font-bold text-gray-800">
              {modo === 'senha' || modo === 'magiclink' ? 'Entrar no Sistema' : 
               modo === 'cadastro' ? 'Criar Conta' : 
               modo === 'atualizar' ? 'Nova Senha' : 'Recuperar Senha'}
            </h1>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1 text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap mb-4 border-b border-gray-200">
            <button
              type="button"
              onClick={() => { setModo('senha'); setErro(null); setSucesso(null); }}
              className={clsx(
                'flex-1 py-2 text-center text-sm font-medium transition-colors',
                modo === 'senha'
                  ? 'border-b-2 border-blue-600 text-blue-600'
                  : 'text-gray-500 hover:text-gray-700'
              )}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => { setModo('magiclink'); setErro(null); setSucesso(null); }}
              className={clsx(
                'flex-1 py-2 text-center text-sm font-medium transition-colors',
                modo === 'magiclink'
                  ? 'border-b-2 border-blue-600 text-blue-600'
                  : 'text-gray-500 hover:text-gray-700'
              )}
            >
              {usaOtpNeon ? 'Código Email' : 'Link Email'}
            </button>
            <button
              type="button"
              onClick={() => { setModo('cadastro'); setErro(null); setSucesso(null); }}
              className={clsx(
                'flex-1 py-2 text-center text-sm font-medium transition-colors',
                modo === 'cadastro'
                  ? 'border-b-2 border-blue-600 text-blue-600'
                  : 'text-gray-500 hover:text-gray-700'
              )}
            >
              Cadastrar
            </button>
          </div>

          {erro && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md">
              <p className="text-sm text-red-700">{erro}</p>
            </div>
          )}

          {sucesso && (
            <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-md">
              <p className="text-sm text-green-700">{sucesso}</p>
            </div>
          )}

          <form onSubmit={
            modo === 'senha' ? handleLogin : 
            modo === 'magiclink' ? handleMagicLink : 
            modo === 'cadastro' ? handleCadastro : 
            modo === 'atualizar' ? handleAtualizarSenha : handleRecuperacao
          }>
            {modo !== 'atualizar' && (
              <div className="mb-4">
                <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
                  Email
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Mail className="h-5 w-5 text-gray-400" />
                  </div>
                  <input
                    type="email"
                    id="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seu@email.com"
                    required
                    className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            )}

            {modo === 'magiclink' && usaOtpNeon && otpEnviado && (
              <div className="mb-4">
                <label htmlFor="codigo-otp" className="block text-sm font-medium text-gray-700 mb-1">
                  Código recebido por email
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <KeyRound className="h-5 w-5 text-gray-400" />
                  </div>
                  <input
                    type="text"
                    id="codigo-otp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    pattern="\d{6}"
                    value={codigoOtp}
                    onChange={(e) => setCodigoOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    required
                    className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 tracking-widest"
                  />
                </div>
                <div className="flex justify-end mt-2">
                  <button
                    type="button"
                    onClick={() => { setOtpEnviado(false); setCodigoOtp(''); setErro(null); setSucesso(null); }}
                    className="text-xs text-blue-600 hover:text-blue-800 font-medium"
                  >
                    Reenviar código
                  </button>
                </div>
              </div>
            )}

            {(modo === 'senha' || modo === 'cadastro' || modo === 'atualizar') && (
              <div className={modo === 'atualizar' ? 'mb-4' : 'mb-6'}>
                <label htmlFor="senha" className="block text-sm font-medium text-gray-700 mb-1">
                  {modo === 'atualizar' ? 'Nova Senha' : 'Senha'}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Lock className="h-5 w-5 text-gray-400" />
                  </div>
                  <input
                    type="password"
                    id="senha"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder={modo === 'atualizar' ? "Sua nova senha" : "Sua senha"}
                    required
                    minLength={6}
                    className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            )}

            {modo === 'atualizar' && (
              <div className="mb-6">
                <label htmlFor="confirmar-senha" className="block text-sm font-medium text-gray-700 mb-1">
                  Confirmar Nova Senha
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Lock className="h-5 w-5 text-gray-400" />
                  </div>
                  <input
                    type="password"
                    id="confirmar-senha"
                    value={confirmarSenha}
                    onChange={(e) => setConfirmarSenha(e.target.value)}
                    placeholder="Repita sua nova senha"
                    required
                    minLength={6}
                    className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            )}
            
            {modo === 'senha' && (
              <div className="flex justify-end mb-4">
                <button
                  type="button"
                  onClick={() => { setModo('recuperacao'); setErro(null); setSucesso(null); }}
                  className="text-sm text-blue-600 hover:text-blue-800 font-medium"
                >
                  Esqueci minha senha
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={carregando}
              className={clsx(
                'w-full flex items-center justify-center gap-2 py-2 px-4 rounded-md text-white font-medium transition-colors',
                carregando
                  ? 'bg-gray-400 cursor-not-allowed'
                  : 'bg-blue-600 hover:bg-blue-700'
              )}
            >
              {carregando ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Processando...
                </>
              ) : modo === 'senha' ? (
                <>
                  <Lock className="h-5 w-5" />
                  Entrar
                </>
              ) : modo === 'cadastro' ? (
                <>
                  <Lock className="h-5 w-5" />
                  Cadastrar
                </>
              ) : modo === 'recuperacao' ? (
                <>
                  <Send className="h-5 w-5" />
                  Recuperar Senha
                </>
              ) : modo === 'atualizar' ? (
                <>
                  <Lock className="h-5 w-5" />
                  Atualizar Senha
                </>
              ) : usaOtpNeon && otpEnviado ? (
                <>
                  <KeyRound className="h-5 w-5" />
                  Confirmar Código
                </>
              ) : (
                <>
                  <Send className="h-5 w-5" />
                  {usaOtpNeon ? 'Enviar Código' : 'Enviar Link'}
                </>
              )}
            </button>
          </form>

          <p className="mt-4 text-xs text-center text-gray-500">
            {modo === 'senha' && 'Ainda não tem conta? '}
            {modo === 'senha' && (
              <button type="button" onClick={() => setModo('cadastro')} className="ml-1 text-blue-600 hover:text-blue-800 font-medium">
                Cadastre-se
              </button>
            )}
            
            {(modo === 'recuperacao' || modo === 'cadastro' || modo === 'atualizar') && 'Já tem uma conta? '}
            {(modo === 'recuperacao' || modo === 'cadastro' || modo === 'atualizar') && (
              <button type="button" onClick={() => setModo('senha')} className="ml-1 text-blue-600 hover:text-blue-800 font-medium">
                Faça login
              </button>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}