import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { AppLogo } from "../ui/AppLogo";
import { useAuth } from "../../context/useAuth";
import { getCharacterById, listarMinhasCampanhas } from "../../services/api";
import "./AppShell.css";
import "./AppShellCampaign.css";

export function AppShell() {
  const { user, logout } = useAuth();
  const location = useLocation();

  // Dentro das rotas de campanha ou de ficha, identifica o contexto
  const matchCampanha = location.pathname.match(/^\/campanha\/([^/]+)/);
  const matchPersonagem = location.pathname.match(/^\/personagem\/([^/]+)/);
  const personagemAtual = Boolean(matchPersonagem);

  const [personagemCampanhaId, setPersonagemCampanhaId] = useState("");
  const [nomeCampanha, setNomeCampanha] = useState("");
  const [menuAberto, setMenuAberto] = useState(false);
  const [erroLogout, setErroLogout] = useState("");

  const rotaPersonagemId = matchPersonagem ? matchPersonagem[1] : undefined;

  // Se estiver na ficha do personagem, tenta descobrir se ele pertence a uma campanha
  useEffect(() => {
    if (!rotaPersonagemId) {
      setPersonagemCampanhaId("");
      return;
    }

    let ativo = true;
    getCharacterById(rotaPersonagemId)
      .then((char) => {
        if (ativo && char?.campanhaId) {
          setPersonagemCampanhaId(char.campanhaId);
        } else if (ativo) {
          setPersonagemCampanhaId("");
        }
      })
      .catch(() => {
        if (ativo) setPersonagemCampanhaId("");
      });

    return () => {
      ativo = false;
    };
  }, [rotaPersonagemId]);

  const campanhaId = matchCampanha ? matchCampanha[1] : personagemCampanhaId;

  useEffect(() => {
    if (!campanhaId) {
      setNomeCampanha("");
      return;
    }

    let ativo = true;

    listarMinhasCampanhas()
      .then((campanhas) => {
        if (ativo) {
          setNomeCampanha(
            campanhas.find((item) => item.id === campanhaId)?.nome ?? "",
          );
        }
      })
      .catch(() => {
        if (ativo) setNomeCampanha("");
      });

    return () => {
      ativo = false;
    };
  }, [campanhaId]);

  return (
    <div className="app-shell">
      <aside className={menuAberto ? "app-sidebar app-sidebar--open" : "app-sidebar"}>
        <div className="app-sidebar-header">
          <div className="app-sidebar-brand">
            <AppLogo size={32} to="/" />

          </div>

          <button
            type="button"
            className="btn-ghost app-sidebar-menu-toggle"
            aria-controls="app-sidebar-navigation"
            aria-expanded={menuAberto}
            onClick={() => setMenuAberto((aberto) => !aberto)}
          >
            {menuAberto ? "Fechar menu" : "Menu"}
            <span aria-hidden="true">{menuAberto ? "−" : "+"}</span>
          </button>
        </div>

        <nav id="app-sidebar-navigation" className="app-sidebar-nav" aria-label="Navegação principal">
          <NavLink
            to="/"
            end
            className={({ isActive }) => isActive || personagemAtual ? "active" : undefined}
            onClick={() => setMenuAberto(false)}
          >
            Meus personagens
          </NavLink>

          <NavLink to="/campanhas" end onClick={() => setMenuAberto(false)}>
            Campanhas
          </NavLink>

          <NavLink to="/regras/classes" onClick={() => setMenuAberto(false)}>
            Classes e habilidades
          </NavLink>

          <NavLink to="/bestiario" onClick={() => setMenuAberto(false)}>
            Bestiário
          </NavLink>

          <NavLink to="/dados" onClick={() => setMenuAberto(false)}>
            Dados
          </NavLink>

          <NavLink to="/creditos" onClick={() => setMenuAberto(false)}>
            Créditos
          </NavLink>

          {campanhaId && (
            <>
              <span className="app-sidebar-section">
                {nomeCampanha || "Campanha atual"}
              </span>

              <NavLink to={"/campanha/" + campanhaId} end onClick={() => setMenuAberto(false)}>
                Visão geral
              </NavLink>
              <NavLink to={"/campanha/" + campanhaId + "/mapa"} onClick={() => setMenuAberto(false)}>
                Mapa
              </NavLink>
              <NavLink to={"/campanha/" + campanhaId + "/bestiario"} onClick={() => setMenuAberto(false)}>
                Bestiário
              </NavLink>
              <NavLink to={"/campanha/" + campanhaId + "/loja"} onClick={() => setMenuAberto(false)}>
                Loja
              </NavLink>
              <NavLink to={"/campanha/" + campanhaId + "/dados"} onClick={() => setMenuAberto(false)}>
                Dados
              </NavLink>
            </>
          )}
        </nav>

        <div className="app-sidebar-footer">
          <div
            className="app-sidebar-account"
            aria-label={`Conta conectada: ${user?.nome || "Aventureiro"}`}
          >
            <span className="app-sidebar-account-mark" aria-hidden="true">
              {user?.nome?.trim().charAt(0).toUpperCase() || "A"}
            </span>

            <span className="app-sidebar-account-details">
              <span className="app-sidebar-account-label">Conta conectada</span>
              <span className="app-sidebar-user" title={user?.nome}>
                {user?.nome || "Aventureiro"}
              </span>
            </span>
          </div>

          {erroLogout && <p className="app-sidebar-error" role="alert">{erroLogout}</p>}
          <button
            className="btn-ghost app-sidebar-logout"
            aria-label="Sair da conta"
            onClick={() => {
              setErroLogout("");
              void logout().catch((error: unknown) => {
                setErroLogout(error instanceof Error ? error.message : "Não foi possível sair da conta.");
              });
            }}
          >
            Sair
          </button>
        </div>
      </aside>

      <main className="app-content">
        <Outlet />
      </main>
    </div>
  );
}
