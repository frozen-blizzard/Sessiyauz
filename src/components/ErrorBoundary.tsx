import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Kutilmagan xatolik yuz berdi.' };
  }

  componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF9FE] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E5DDF5] rounded-2xl p-8 text-center">
            <div className="w-12 h-12 rounded-xl bg-[#FDF2F8] text-[#BE185D] flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-xl font-bold text-[#210B42] mb-2">
              Ilovada xatolik yuz berdi
            </h1>
            <p className="text-sm text-[#5B4D7A] mb-6 leading-relaxed">
              Sahifani yangilab qayta urinib ko‘ring. Agar muammo davom etsa, chiqib qayta kiring.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B1870] text-white text-sm font-semibold hover:bg-[#2E1259] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Sahifani yangilash
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
