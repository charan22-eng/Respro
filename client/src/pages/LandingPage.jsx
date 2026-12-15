import { useState } from 'react';
import PropTypes from 'prop-types';
import logo from '../../favicon.svg';
import pine from '../assets/branch-pine.webp';
import GitHubIcon from '../components/GitHubIcon';
import RepoInput from '../components/RepoInput';
import RepoSelector from '../components/RepoSelector';
import { githubLoginUrl } from '../utils/api';

const revisions = [
  {
    sha: 'c8a2f10', branch: 'main', author: 'Alex Lee', message: 'Keep the last snapshot during sync retries',
    detail: 'The overview stays readable while GitHub is busy. The sync worker now keeps the last successful snapshot until fresh data arrives.',
    files: ['src/sync/retry.ts', 'src/views/Overview.tsx'],
  },
  {
    sha: 'b571de4', branch: 'fix/reviews', author: 'Jordan Lee', message: 'Fix time to first review',
    detail: 'Editing a review used to restart the clock. The report now uses the first submitted review and excludes drafts.',
    files: ['src/metrics/reviews.ts', 'tests/reviews.test.ts'],
  },
  {
    sha: '72dca1f', branch: 'docs/setup', author: 'Sam Rivera', message: 'Document the local database setup',
    detail: 'The setup guide now includes the database migration command and a check that confirms the worker has started.',
    files: ['README.md'],
  },
];

function SampleRepository() {
  const [selected, setSelected] = useState(revisions[0]);
  return (
    <section id="example" aria-label="Example repository" className="landing-wrap scroll-mt-4 border-t border-surface-300 pb-16 pt-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <GitHubIcon className="h-5 w-5" />
          <h2 className="text-lg tracking-tight">studio <span className="text-surface-400">/</span> <strong className="font-semibold">atlas</strong></h2>
        </div>
        <span className="font-mono text-xs text-surface-600">Example repository</span>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[1.25fr_1fr] lg:gap-12">
        <div>
          <h3 className="sr-only">Latest commits</h3>
          <ol className="divide-y divide-surface-200 border-y border-surface-200">
            {revisions.map(revision => (
              <li key={revision.sha}>
                <button type="button" aria-pressed={selected === revision} aria-controls="revision-detail"
                  onClick={() => setSelected(revision)}
                  className="group flex min-h-14 w-full items-center gap-3 px-2 py-3 text-left text-sm hover:bg-surface-100 aria-pressed:bg-brand-50">
                  <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-surface-400 group-aria-pressed:border-brand-600 group-aria-pressed:bg-brand-600" />
                  <span className="min-w-0 flex-1 font-medium">{revision.message}</span>
                  <code className="text-xs text-surface-600 group-aria-pressed:text-brand-700">{revision.sha}</code>
                  <span aria-hidden="true" className="pr-1 text-lg text-surface-500 group-aria-pressed:text-brand-700">→</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div id="revision-detail" aria-live="polite" className="min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-[1.65rem] font-medium leading-tight tracking-tight">Commit summary</h3>
            <code className="text-xs text-brand-700">{selected.branch} · {selected.sha}</code>
          </div>
          <p className="mt-2 max-w-prose text-[15px] leading-6 text-surface-700">{selected.detail}</p>
          <p className="mt-3 text-xs text-surface-600">{selected.author} changed {selected.files.length === 1 ? '1 file' : selected.files.length + ' files'}</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {selected.files.map(file => <li key={file} className="chip font-mono font-normal">{file}</li>)}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function LandingHeader({ user, themeControl, showExample = false }) {
  return (
    <header>
      <div className="landing-wrap flex min-h-[4.75rem] items-center justify-between gap-2 border-b border-surface-200 sm:min-h-[5.25rem]">
        <div className="wordmark">
          <img src={logo} alt="" className="h-8 w-8" />
          <span>respro</span>
        </div>
        <div className="flex min-w-0 items-center gap-1 sm:gap-5">
          {showExample && <a href="#example" className="hidden text-sm text-surface-700 hover:underline sm:inline">Explore example</a>}
          {themeControl}
          {user ? <span className="truncate text-sm font-medium text-surface-700">@{user.login}</span> : (
            <a href={githubLoginUrl()} className="btn-secondary" aria-label="Sign in with GitHub">
              <GitHubIcon className="h-4 w-4 shrink-0" />
              <span className="hidden min-[400px]:inline">Sign in with GitHub</span>
              <span className="min-[400px]:hidden">Sign in</span>
            </a>
          )}
        </div>
      </div>
    </header>
  );
}

function LandingPage({ user, onSubmit, isLoading, installUrl, accountError, themeControl }) {
  const [useManualInput, setUseManualInput] = useState(false);
  const showRepos = user && !useManualInput;
  return (
    <>
      <LandingHeader user={user} themeControl={themeControl} showExample />
      <main id="main-content" tabIndex={-1}>
        {accountError && <p role="alert" className="landing-wrap mt-4 rounded-lg bg-danger-50 p-3 text-sm text-danger-800">{accountError}</p>}
        <div className="landing-wrap grid items-center gap-8 py-10 sm:py-14 lg:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)] lg:gap-5 lg:py-[clamp(3rem,5vw,5.5rem)]">
          <div className="min-w-0">
            <h1 className="landing-headline">
              {showRepos ? <>Pick a <em>repository.</em></> : <>What changed<br /><em>in your repo?</em></>}
            </h1>
            <p className="mt-5 max-w-[28rem] text-base leading-relaxed text-surface-600 lg:text-[1.1rem]">
              Follow commits, spot pull requests that need review, and inspect changes on GitHub.
            </p>
            <section aria-labelledby="connect-heading" className="mt-7 max-w-[34rem]">
              <h2 id="connect-heading" className="sr-only">Connect a repository</h2>
              {showRepos ? (
                <RepoSelector onSubmit={onSubmit} isLoading={isLoading} onSwitchToManual={() => setUseManualInput(true)} />
              ) : (
                <>
                  <RepoInput onSubmit={onSubmit} isLoading={isLoading} inline />
                  {user && <button type="button" className="btn-ghost mt-2 px-0 text-brand-800" onClick={() => setUseManualInput(false)}>Choose from your repositories</button>}
                </>
              )}
            </section>
            <p className="mt-4 max-w-[32rem] text-[13px] leading-5 text-surface-600">
              {user && installUrl ? <><a className="font-medium text-brand-800 underline underline-offset-4" href={installUrl}>Install the GitHub App</a> to open private repositories.</>
                : !user ? <>Public repos open directly. <a href={githubLoginUrl()} className="font-medium text-brand-800 underline underline-offset-4">Sign in for private repos.</a></> : 'Choose a repository you have access to on GitHub.'}
            </p>
          </div>
          <img src={pine} alt="" width="1536" height="1024" fetchpriority="high" className="landing-art mx-auto w-full max-w-[38rem] lg:max-w-none" />
        </div>
        <SampleRepository />
      </main>
    </>
  );
}

LandingHeader.propTypes = { user: PropTypes.object, themeControl: PropTypes.node, showExample: PropTypes.bool };
LandingPage.propTypes = {
  user: PropTypes.object,
  onSubmit: PropTypes.func.isRequired,
  isLoading: PropTypes.bool,
  installUrl: PropTypes.string,
  accountError: PropTypes.string,
  themeControl: PropTypes.node,
};

export default LandingPage;
