import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[J.A.R.V.I.S. ErrorBoundary]', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-screen bg-gray-950 text-cyan-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-2xl bg-gray-900/90 border border-amber-500/40 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-amber-300">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="font-tech font-bold text-base tracking-wider">
                J.A.R.V.I.S. DIAGNOSTIC RECOVERY
              </h2>
            </div>
            <p className="text-xs text-cyan-200/80 leading-relaxed break-words font-mono bg-black/40 p-3 rounded-xl border border-cyan-500/20">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-gray-950 font-tech font-bold text-xs flex items-center gap-2"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>RECOVER INTERFACE</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
