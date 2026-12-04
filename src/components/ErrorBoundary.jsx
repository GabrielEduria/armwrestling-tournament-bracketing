import { Component } from 'react';
import { LS_KEY } from '../lib/persist.js';

// Catches a crash while drawing the screen and shows what happened, instead of a blank page.
// The tournament data is not touched: it was saved before the screen was drawn.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error('Screen error:', error, info?.componentStack);
  }
  componentDidUpdate(prev) {
    // Moving to another screen clears the error.
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  download = () => {
    const raw = localStorage.getItem(LS_KEY) || '{}';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    a.download = `tournament-rescue_${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    a.click();
  };
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="panel" role="alert" style={{ borderColor: 'var(--danger)', marginTop: 16 }}>
        <h2 style={{ color: 'var(--danger)' }}>Something went wrong on this screen</h2>
        <p className="m-0">
          Your results are safe: everything was saved before this happened. Send this message to the developer:
        </p>
        <pre className="m-0 whitespace-pre-wrap font-mono text-sm" style={{ background: 'var(--bg)', padding: 10, borderRadius: 8 }}>
          {String(error?.stack || error).slice(0, 1200)}
        </pre>
        <div className="row">
          {this.props.onHome && (
            <button type="button" className="btn primary" onClick={() => { this.setState({ error: null }); this.props.onHome(); }}>
              Back to All Divisions
            </button>
          )}
          <button type="button" className="btn ghost" onClick={() => this.setState({ error: null })}>
            Try again
          </button>
          <button type="button" className="btn ghost" onClick={() => location.reload()}>
            Reload page
          </button>
          <button type="button" className="btn ghost" onClick={this.download}>
            Download data
          </button>
        </div>
      </div>
    );
  }
}
