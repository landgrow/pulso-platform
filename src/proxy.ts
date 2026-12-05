import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ACTIVE_ORG_COOKIE, resolveHomePath } from "@/lib/auth/client-portal";
import { hqPathRequiresStaff } from "@/lib/auth/hq-guard";
import {
  autoLoginDeDesenvolvimento as emAutoLogin,
  cookiesDeSessao,
  sessaoEncerrada,
} from "@/lib/auth/sessao";

export async function proxy(request: NextRequest): Promise<NextResponse> {
  // `res` precisa ser reatribuível (let, não const) — o setAll abaixo troca a
  // resposta inteira por uma nova toda vez que o Supabase escreve cookies de
  // sessão (login, refresh de token). Um Object.assign(res.cookies, ...) em
  // cima de uma resposta fixa parece funcionar mas nunca propaga o
  // Set-Cookie de verdade pro navegador — a sessão nunca gruda.
  let res = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          res = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            res.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Atualiza/refresca a sessão — verifica JWT e renova refresh token se necessário.
  const {
    data: { user: usuarioDoToken },
    error,
  } = await supabase.auth.getUser();
  let user = usuarioDoToken;

  // Detecta sessão expirada para mostrar mensagem amigável.
  const isExpired =
    error?.message?.includes("refresh_token_not_found") ||
    error?.message?.includes("Invalid JWT");

  const pathname = request.nextUrl.pathname;

  // Rotas públicas — não precisam de autenticação.
  const publicRoutes = [
    "/",
    "/login",
    "/forgot-password",
    "/reset-password",
    "/auth/callback",
    "/auth/confirm",
    "/privacy",
    "/terms",
    "/robots.txt",
  ];
  const stayWhenAuthenticated = new Set([
    "/reset-password",
    "/auth/callback",
    "/auth/confirm",
  ]);
  const isPublicRoute =
    publicRoutes.some((r) => pathname === r) ||
    pathname.startsWith("/api/cron") ||
    pathname.startsWith("/api/fluxos/webhook/");

  // Escape hatch do auto-login: /login?manual=1 sempre mostra a tela de
  // login de verdade, mesmo com auto-login configurado — usado pra logar
  // como outra conta (ex: ver o sistema como um cliente).
  const isManualLogin =
    pathname === "/login" && request.nextUrl.searchParams.has("manual");

  const autoLoginDeDesenvolvimento = emAutoLogin();
  // O pedido de autorização do Claude precisa sobreviver ao login.
  const voltarPara =
    pathname === "/oauth/consent"
      ? `${pathname}${request.nextUrl.search}`
      : pathname;

  // Navegador foi fechado ou ficou parado: o token do Supabase ainda vale,
  // mas a pessoa precisa entrar de novo.
  if (
    user &&
    !autoLoginDeDesenvolvimento &&
    !stayWhenAuthenticated.has(pathname) &&
    sessaoEncerrada((nome) => request.cookies.has(nome))
  ) {
    // "local": encerra só este navegador, não os outros aparelhos da pessoa.
    await supabase.auth.signOut({ scope: "local" });
    user = null;
    if (!isPublicRoute) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      url.searchParams.set("expired", "1");
      url.searchParams.set("redirectTo", voltarPara);
      const saida = NextResponse.redirect(url);
      res.cookies.getAll().forEach((cookie) => saida.cookies.set(cookie));
      return saida;
    }
  }

  // Sessão expirada — redireciona para login com parâmetro.
  if (!isPublicRoute && isExpired) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("expired", "1");
    return NextResponse.redirect(url);
  }

  // ─── Auto-login SÓ em desenvolvimento local ──────────────────────────────
  // NODE_ENV é decidido pelo próprio Next.js (dev vs. build/start), não é algo
  // configurável por engano — nunca é "development" num deploy real. Sem
  // sessão, evita a tela de login toda hora durante o trabalho de construção;
  // exige DEV_AUTO_LOGIN_EMAIL/PASSWORD no .env.local (nunca commitado).
  if (!isPublicRoute && !isManualLogin && !user && autoLoginDeDesenvolvimento) {
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: process.env.DEV_AUTO_LOGIN_EMAIL!,
      password: process.env.DEV_AUTO_LOGIN_PASSWORD!,
    });
    if (!signInError) {
      for (const c of cookiesDeSessao()) {
        res.cookies.set(c.name, c.value, c.options);
      }
      return res;
    }
  }

  // Não autenticado — redireciona para login.
  if (!isPublicRoute && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("redirectTo", voltarPara);
    return NextResponse.redirect(url);
  }

  // Quem já entrou não fica na tela de login. Cliente abre em /{slug};
  // equipe da Land Grow segue para o painel.
  if (
    user &&
    (pathname === "/dashboard" || pathname === "/login") &&
    !isManualLogin
  ) {
    const home = await resolveHomePath(
      supabase,
      user.id,
      request.cookies.get(ACTIVE_ORG_COOKIE)?.value ?? null,
    );
    const shouldLeave =
      pathname === "/login" ? home !== pathname : home !== "/dashboard";
    if (shouldLeave) {
      const url = request.nextUrl.clone();
      url.pathname = home;
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  // Autenticado em rota pública — vai para dashboard. Exceto home:
  // o protótipo estático é só uma referência visual, não uma tela de auth —
  // não faz sentido expulsar quem está logado de lá pro dashboard.
  if (
    isPublicRoute &&
    user &&
    pathname !== "/" &&
    pathname !== "/login" &&
    pathname !== "/privacy" &&
    pathname !== "/terms" &&
    !pathname.startsWith("/api/cron") &&
    !pathname.startsWith("/api/fluxos/webhook/") &&
    !isManualLogin &&
    !stayWhenAuthenticated.has(pathname)
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  if (user && hqPathRequiresStaff(pathname)) {
    const home = await resolveHomePath(
      supabase,
      user.id,
      request.cookies.get(ACTIVE_ORG_COOKIE)?.value ?? null,
    );
    if (home !== "/dashboard") {
      const url = request.nextUrl.clone();
      url.pathname = home;
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  return res;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$|api/webhook|api/mcp|\\.well-known).*)",
  ],
};
