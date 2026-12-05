/**
 * Login não fica aberto sozinho. Dois cookies precisam existir:
 * - NAVEGADOR: sem validade, some quando o navegador é fechado.
 * - ATIVIDADE: vence após o limite parado; só o uso da pessoa renova
 *   (as consultas automáticas da tela não renovam).
 * Quem vence é o próprio navegador, então não depende de comparar relógios.
 */
export const COOKIE_NAVEGADOR = "pulso_navegador";
export const COOKIE_ATIVIDADE = "pulso_ativo";
export const LIMITE_PARADO_SEGUNDOS = 30 * 60;

export interface CookieDeSessao {
  name: string;
  value: string;
  options: {
    path: "/";
    sameSite: "lax";
    secure: boolean;
    maxAge?: number;
  };
}

/** Os cookies gravados no momento em que a pessoa entra. */
export function cookiesDeSessao(): CookieDeSessao[] {
  const base = {
    path: "/" as const,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
  };
  return [
    { name: COOKIE_NAVEGADOR, value: "1", options: base },
    {
      name: COOKIE_ATIVIDADE,
      value: "1",
      options: { ...base, maxAge: LIMITE_PARADO_SEGUNDOS },
    },
  ];
}

export function sessaoEncerrada(temCookie: (nome: string) => boolean): boolean {
  return !temCookie(COOKIE_NAVEGADOR) || !temCookie(COOKIE_ATIVIDADE);
}

/** Auto-login local: só `next dev` com e-mail e senha no .env.local. */
export function autoLoginDeDesenvolvimento(): boolean {
  return Boolean(
    process.env.NODE_ENV === "development" &&
    process.env.DEV_AUTO_LOGIN_EMAIL &&
    process.env.DEV_AUTO_LOGIN_PASSWORD,
  );
}
