import { useState, useEffect, useRef, forwardRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import PropTypes from 'prop-types';
import { analyzeCommit } from '../utils/api';

/**
 * CommitAnalyzer Component
 * Compact, scannable AI-powered commit diff analysis
 * Supports both manual SHA input and external trigger via initialSha prop
 */
const CommitAnalyzer = forwardRef(function CommitAnalyzer({ owner, repo, initialSha, onAskCommit }, ref) {
  const [sha, setSha] = useState('');
  const pendingShaRef = useRef(null);
  const requestRef = useRef(null);
  const validSha = /^[a-f\d]{7,40}$/i;

  const mutation = useMutation({
    mutationFn: async (shaToAnalyze) => {
      requestRef.current?.abort();
      const controller = new AbortController();
      requestRef.current = controller;
      try {
        return await analyzeCommit(owner, repo, shaToAnalyze, controller.signal);
      } finally {
        if (requestRef.current === controller) requestRef.current = null;
      }
    },
  });
  useEffect(() => () => requestRef.current?.abort(), []);

  // Auto-trigger when initialSha changes from parent (contributor click)
  useEffect(() => {
    if (validSha.test(initialSha || '')) {
      setSha(initialSha);
      pendingShaRef.current = initialSha;
    }
  }, [initialSha]);

  // Trigger mutation after sha state updates from initialSha
  useEffect(() => {
    if (pendingShaRef.current && sha === pendingShaRef.current) {
      mutation.mutate(pendingShaRef.current);
      pendingShaRef.current = null;
    }
  }, [sha]);

  const handleAnalyze = (e) => {
    e.preventDefault();
    if (validSha.test(sha.trim()) && !mutation.isPending) {
      mutation.mutate(sha.trim());
    }
  };

  const result = mutation.data;
  const analyzedSha = result?.commitMeta?.sha;
  const commitUrl = validSha.test(analyzedSha || '')
    ? 'https://github.com/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo) + '/commit/' + analyzedSha
    : null;

  const typeConfig = {
    feature:  { color: 'bg-brand-100 text-brand-800', label: 'Feature' },
    bugfix:   { color: 'bg-danger-100 text-danger-800', label: 'Bug Fix' },
    refactor: { color: 'bg-plum-100 text-plum-800', label: 'Refactor' },
    config:   { color: 'bg-surface-100 text-surface-700', label: 'Config' },
    test:     { color: 'bg-info-100 text-info-800', label: 'Test' },
    docs:     { color: 'bg-warning-100 text-warning-800', label: 'Docs' },
    minor:    { color: 'bg-surface-100 text-surface-500', label: 'Minor' },
    unknown:  { color: 'bg-surface-100 text-surface-500', label: 'Unknown' },
  };

  const impactConfig = {
    low:    { color: 'text-success-700 bg-success-50 border-success-200', dot: 'bg-success-500' },
    medium: { color: 'text-warning-700 bg-warning-50 border-warning-200', dot: 'bg-warning-500' },
    high:   { color: 'text-danger-700 bg-danger-50 border-danger-200', dot: 'bg-danger-500' },
  };

  const tc = typeConfig[result?.type] || typeConfig.unknown;
  const ic = impactConfig[result?.changeImpact] || impactConfig.medium;

  return (
    <div ref={ref} className="min-w-0 space-y-4">
      {/* Header with SHA input */}
      <div className="premium-card p-4 sm:p-5">
        <label htmlFor="analyzer-sha" className="mb-2 block text-sm font-semibold">Commit or revision</label>
        <form onSubmit={handleAnalyze} className="flex min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center">
          <input
            id="analyzer-sha"
            type="text"
            value={sha}
            onChange={(e) => setSha(e.target.value)}
            placeholder="Paste a commit SHA"
            aria-label="Commit SHA"
            className="input-primary min-w-0 flex-1 font-mono"
          />
          <button
            type="submit"
            disabled={mutation.isPending || !validSha.test(sha.trim())}
            className="btn-brand text-sm px-5 py-2"
          >
            {mutation.isPending ? 'Analyzing…' : 'Analyze commit'}
          </button>
        </form>
      </div>

      {/* Loading */}
      {mutation.isPending && (
        <div className="premium-card flex items-start gap-3 p-5 text-surface-600" role="status">
          <svg aria-hidden="true" className="h-5 w-5 shrink-0 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <div>
            <p className="text-sm font-semibold text-surface-900">Commit analysis in progress</p>
            <p className="mt-1 text-sm">The job can continue while you browse GitHub activity.</p>
          </div>
        </div>
      )}

      {/* Error */}
      {mutation.isError && !mutation.isPending && (
        <div className="px-4 sm:px-6 py-4">
          <div role="alert" className="bg-danger-50 border border-danger-200 rounded-xl px-4 py-3 text-sm text-danger-700">
            {mutation.error?.message || 'Analysis failed.'}
          </div>
        </div>
      )}

      {/* Results */}
      {result && !mutation.isPending && (
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-5">
          <section className="dark-panel min-w-0 space-y-3 p-4 sm:p-5" aria-labelledby="commit-source-heading">
            <div>
              <h2 id="commit-source-heading" className="card-title">Commit source</h2>
              {analyzedSha && <code className="mt-2 block break-all font-mono text-xs text-terminal-300">{analyzedSha}</code>}
            </div>
            {result.fileChanges?.length > 0 && <ul className="divide-y divide-terminal-600 rounded-lg bg-terminal-800 px-3">
              {result.fileChanges.map((change, index) => <li key={index} className="break-all py-2 font-mono text-xs text-terminal-300">{change.file}</li>)}
            </ul>}
            {commitUrl && <a className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-terminal-accent underline underline-offset-2" href={commitUrl} target="_blank" rel="noreferrer">View exact diff on GitHub</a>}
          </section>
          <section className="premium-card min-w-0 space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${tc.color}`}>
                {tc.label}
              </span>
              <span className={`inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${ic.color}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${ic.dot}`} />
                <span>{result.changeImpact} impact</span>
              </span>
            </div>
            <span className="text-xs text-surface-600">
              <code className="font-mono">{result.commitMeta?.sha?.substring(0, 7)}</code>
              {' by '}{result.commitMeta?.author}
              {' · '}{result.filesAnalyzed} files
              {result.cached && ' · cached'}
            </span>
          </div>

          <div>
            <h2 className="section-title">Change summary</h2>
            <p className="mt-1.5 break-words text-sm text-surface-700">{result.headline}</p>
          </div>

          {/* File changes table */}
          {result.fileChanges && result.fileChanges.length > 0 && (
            <div className="mb-4">
              <div className="mb-2 text-xs font-medium text-surface-600">Changes identified in the analysis</div>
              <div className="divide-y divide-surface-200 overflow-hidden rounded-xl bg-surface-100">
                {result.fileChanges.map((fc, i) => (
                  <div key={i} className="flex flex-wrap items-start gap-2 px-3 py-2 text-sm hover:bg-surface-50 transition-colors">
                    <code className="text-xs max-w-full break-all rounded bg-brand-50 px-1.5 py-0.5 font-mono text-brand-700">
                      {fc.file}
                    </code>
                    <span className="text-surface-600">{fc.action}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Key insight */}
          {result.keyInsight && (
            <div className="flex items-start space-x-2 bg-surface-100 rounded-xl px-4 py-3">
              <svg className="w-4 h-4 text-brand-600 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              <p className="text-sm text-surface-700">{result.keyInsight}</p>
            </div>
          )}
          {commitUrl && onAskCommit && <button type="button" className="btn-secondary" onClick={() => onAskCommit(analyzedSha)}>Ask about this change</button>}
          </section>
        </div>
      )}
    </div>
  );
});

CommitAnalyzer.displayName = 'CommitAnalyzer';

CommitAnalyzer.propTypes = {
  owner: PropTypes.string.isRequired,
  repo: PropTypes.string.isRequired,
  initialSha: PropTypes.string,
  onAskCommit: PropTypes.func,
};

export default CommitAnalyzer;
