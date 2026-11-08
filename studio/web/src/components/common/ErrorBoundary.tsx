/**
 * Error Boundary Component
 * Catches a render that broke and shows one sentence in Kiln's own state, with a way on, instead of an empty window.
 */

'use client';

import { Component, ReactNode } from 'react';
import { Gone, StateButton } from '@/components/studio/states/states';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  onReset?: () => void;
  /** The room the fallback fills: the window (the whole app), else the room around it. */
  page?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Error caught by boundary:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <Gone page={this.props.page} sentence="This part of Studio stopped working. What you wrote is kept." tech={this.state.error?.message}>
          <StateButton primary onClick={this.handleReset}>Try again</StateButton>
          <StateButton onClick={() => window.location.reload()}>Reload the page</StateButton>
        </Gone>
      );
    }

    return this.props.children;
  }
}
