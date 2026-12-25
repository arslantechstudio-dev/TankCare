import React from 'react';
import { COPY } from '../lib/i18n';
import type { Language } from '../types';

interface Props {
  children: React.ReactNode;
  lang: Language;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error('Unhandled application error:', error);
  }

  render() {
    if (this.state.hasError) {
      const t = COPY[this.props.lang];
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F8F8] px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 border border-[#DCE4E6] text-center">
            <h1 className="font-heading text-xl font-bold text-[#111C20]">{t.errorTitle}</h1>
            <p className="mt-2 text-sm text-[#516167]">{t.errorDesc}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 min-h-[44px] rounded-xl bg-[#0B4F5C] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#073842] transition-colors"
            >
              {t.reloadBtn}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
