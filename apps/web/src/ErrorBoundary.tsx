import { Component, type ReactNode } from 'react';
/** A crash while drawing the page shows a way out instead of a blank screen. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div role="alert" className="grid min-h-screen place-items-center p-6 text-center"><div><h1 className="text-2xl font-bold">Something went wrong</h1><p className="mt-2 text-slate-600">Your saved work is safe.</p><a className="btn mt-5" href="/">Reload TradeGrid</a></div></div>;
  }
}
