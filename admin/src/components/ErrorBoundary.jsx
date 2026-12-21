import React from 'react';
import { Warning, ArrowClockwise } from '@phosphor-icons/react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error, info) {
    console.error('[Admin ErrorBoundary]', error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-paper-50 flex items-center justify-center p-[4vw] sm:p-6">
          <div className="max-w-md w-full bg-white border-2 border-ink shadow-hard-lg p-[6vw] sm:p-8 text-center rounded-[2px]">
            <div className="w-12 h-12 bg-red-500 text-white border-2 border-ink shadow-hard-sm flex items-center justify-center mx-auto mb-4">
              <Warning className="w-6 h-6" weight="duotone" />
            </div>
            <h1 className="display text-xl text-ink mb-2">Something went wrong</h1>
            <p className="text-xs text-ink-mute mb-5 break-words font-medium">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="btn-primary w-full py-2.5 text-xs flex items-center justify-center gap-2"
            >
              <ArrowClockwise className="w-4 h-4" weight="bold" /> Reload Admin Panel
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

