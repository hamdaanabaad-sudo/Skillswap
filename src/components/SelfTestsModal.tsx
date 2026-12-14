import { useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { runAll, type ScenarioResult } from '../tests/scenarios.ts';
import { Modal } from './Modal.tsx';

interface SelfTestsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SelfTestsModal({ open, onClose }: SelfTestsModalProps) {
  const [results, setResults] = useState<ScenarioResult[]>([]);

  useEffect(() => {
    if (!open) return;
    // Runs strictly in memory — never touches saved user state
    setResults(runAll(Date.now()));
  }, [open]);

  const passed = results.filter((r) => r.pass).length;

  return (
    <Modal open={open} title="SkillSwap Self-Tests (Sandboxed In-Memory)" onClose={onClose} maxWidthClass="max-w-2xl">
      <div className="space-y-4">
        <div
          className={`flex items-center justify-between rounded-lg border p-3.5 text-sm font-semibold ${
            passed === results.length
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100'
              : 'border-red-300 bg-red-50 text-red-950 dark:border-red-800 dark:bg-red-950/60 dark:text-red-100'
          }`}
        >
          <span>
            Passed {passed} / {results.length} scenarios (incl. 1000-step fuzz test)
          </span>
          <button
            type="button"
            onClick={() => setResults(runAll(Date.now()))}
            className="min-h-[36px] rounded-md border border-current px-3 py-1 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/10"
          >
            Re-run
          </button>
        </div>

        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {results.map((r) => (
            <li key={r.name} className="flex items-start gap-3 p-3 text-sm">
              {r.pass ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900 dark:text-slate-100">{r.name}</p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{r.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
