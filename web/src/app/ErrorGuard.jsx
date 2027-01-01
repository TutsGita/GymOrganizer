import { Component } from "preact";
import { GridMark } from "../ui/kit.jsx";

// Erro ao desenhar uma tela fica contido nela: as abas continuam funcionando e dá para tentar de novo.
export class ErrorGuard extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error("Erro na tela", error);
  }

  render({ children, onLeave, leaveLabel, overlay = false }, { error }) {
    if (!error) return children;
    const retry = () => this.setState({ error: null });
    const message = (
      <div class="view boot" role="alert">
        <GridMark size={44} />
        <h1>Esta tela não abriu</h1>
        <p class="muted">O que você já registrou continua salvo no aparelho.</p>
        <div class="boot-actions">
          <button class="btn primary" type="button" onClick={retry}>Tentar de novo</button>
          <button class="btn" type="button" onClick={() => { retry(); onLeave(); }}>{leaveLabel}</button>
        </div>
        <p class="small muted">Detalhe: {String(error?.message || error)}</p>
      </div>
    );
    return overlay ? <div class="workout">{message}</div> : message;
  }
}
