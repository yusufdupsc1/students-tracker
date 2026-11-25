import { Component, type ErrorInfo, type ReactNode } from "react";
import { downloadBackup } from "../lib/backup";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  backupMessage: string;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, backupMessage: "" };

  static getDerivedStateFromError(error: Error): State {
    return { error, backupMessage: "" };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("App error:", error, info.componentStack);
  }

  handleRetry = () => {
    this.setState({ error: null, backupMessage: "" });
  };

  handleDashboard = () => {
    window.location.href = "/app";
  };

  handleBackupDownload = async () => {
    try {
      await downloadBackup();
      this.setState({ backupMessage: "ব্যাকআপ ডাউনলোড করা হলো ✓" });
    } catch {
      this.setState({ backupMessage: "ব্যাকআপ ডাউনলোড ব্যর্থ হয়েছে" });
    }
  };

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-full flex items-center justify-center bg-gradient-to-br from-bd-green-50 via-white to-bd-green-50/50 dark:from-slate-950 dark:via-slate-900 dark:to-emerald-950/20 p-6">
          <div className="max-w-md w-full glass-card p-8 text-center shadow-soft-lg">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-bd-red-100 dark:bg-rose-950/60 flex items-center justify-center">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-8 w-8 text-bd-red-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <h1 className="text-xl font-heading font-bold text-bd-red-700 dark:text-rose-400">
              কিছু একটা ভুল হয়েছে
            </h1>
            <p className="text-sm text-gray-600 dark:text-slate-300 mt-3 font-medium">
              পৃষ্ঠাটি লোড করা যায়নি। {this.state.error?.message ?? ""}
            </p>
            {this.state.backupMessage && (
              <p
                className={`mt-3 text-sm font-medium ${
                  this.state.backupMessage.includes("ব্যর্থ")
                    ? "text-bd-red-700 dark:text-rose-400"
                    : "text-bd-green-700 dark:text-emerald-400"
                }`}
              >
                {this.state.backupMessage}
              </p>
            )}
            <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={this.handleRetry}
                className="btn-primary w-full sm:w-auto"
              >
                পুনরায় চেষ্টা করুন
              </button>
              <button
                type="button"
                onClick={this.handleDashboard}
                className="btn-secondary w-full sm:w-auto"
              >
                ড্যাশবোর্ডে ফিরুন
              </button>
              <button
                type="button"
                onClick={this.handleBackupDownload}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-bd-green-600 dark:border-emerald-500 text-bd-green-700 dark:text-emerald-300 px-6 py-3 text-sm font-bold hover:bg-bd-green-50 dark:hover:bg-emerald-950/50 transition-colors"
              >
                <span>⤓</span>
                <span>ব্যাকআপ ডাউনলোড করুন</span>
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
