import { useState, useRef, useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import ReactMarkdown from 'react-markdown';
import { sendChatMessage } from '../utils/api';
import { repositoryTime } from '../utils/repositoryStatus';
import ChatModelPicker, { modelReady, useModelCatalog } from './ChatModelPicker';
import BranchActivity from './BranchActivity';

/**
 * Generate smart suggestions based on repo state
 */
function generateSmartSuggestions(repoData) {
  const suggestions = [];
  const { pullRequests = [], issues = [], blockers = [], contributors = [], commits = [] } = repoData;

  // Always include some core questions
  suggestions.push({
    text: "Give me a quick project status update",
    icon: "pulse",
    category: "overview"
  });

  // PR-based suggestions
  if (pullRequests.length > 0) {
    suggestions.push({
      text: `What's the status of the ${pullRequests.length} open PRs?`,
      icon: "pr",
      category: "prs"
    });
    const oldestPR = pullRequests[pullRequests.length - 1];
    if (oldestPR) {
      suggestions.push({
        text: `Why is PR #${oldestPR.number} still open?`,
        icon: "pr",
        category: "prs"
      });
    }
  }

  // Issue-based suggestions
  if (issues.length > 0) {
    const bugIssues = issues.filter(i => i.labels?.some(label => (typeof label === 'string' ? label : label?.name || '').toLowerCase().includes('bug')));
    if (bugIssues.length > 0) {
      suggestions.push({
        text: `Tell me about the ${bugIssues.length} bug${bugIssues.length > 1 ? 's' : ''} we need to fix`,
        icon: "bug",
        category: "issues"
      });
    }
  }

  // Blocker-based suggestions
  if (blockers.length > 0) {
    suggestions.push({
      text: `Explain the ${blockers.length} blocker${blockers.length > 1 ? 's' : ''} and how to resolve them`,
      icon: "warning",
      category: "blockers"
    });
  }

  // Contributor suggestions
  if (contributors.length > 1) {
    suggestions.push({
      text: "Who's been most active this week?",
      icon: "users",
      category: "team"
    });
    suggestions.push({
      text: "Are there any collaboration issues or work overlap?",
      icon: "collision",
      category: "team"
    });
  }

  // Commit activity suggestions
  if (commits.length > 0) {
    suggestions.push({
      text: "Summarize what changed in the last few days",
      icon: "commits",
      category: "activity"
    });
  }

  // Add a planning question
  suggestions.push({
    text: "What should the team focus on next?",
    icon: "target",
    category: "planning"
  });

  return suggestions.slice(0, 6);
}

/**
 * Icon component for suggestions
 */
function SuggestionIcon({ type }) {
  const icons = {
    pulse: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
    pr: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
      </svg>
    ),
    bug: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
      </svg>
    ),
    warning: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    users: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5-9a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z" />
      </svg>
    ),
    collision: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
    ),
    commits: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
      </svg>
    ),
    target: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
      </svg>
    )
  };
  return icons[type] || icons.pulse;
}

SuggestionIcon.propTypes = {
  type: PropTypes.string.isRequired
};

/**
 * Message component with markdown rendering
 */
function ChatMessage({ message, isStreaming }) {
  const isUser = message.role === 'user';
  const isError = message.isError;

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className={`min-w-0 max-w-[90%] break-words rounded-xl px-3.5 py-2.5 ${
        isUser
          ? 'bg-brand-100 text-surface-900'
          : isError
            ? 'bg-danger-50 text-danger-700 border border-danger-200'
            : 'bg-surface-100 text-surface-800'
      }`}>
        {isUser ? (
          <p className="text-sm whitespace-pre-wrap">{message.content}</p>
        ) : (
          <div className="chat-markdown text-sm leading-6">
            <ReactMarkdown disallowedElements={['img', 'a']} unwrapDisallowed>{message.content}</ReactMarkdown>
          </div>
        )}
        {!!message.sources?.length && (
          <div className="mt-3 border-t border-surface-200 pt-2">
            <details>
            <summary className="cursor-pointer py-1 text-xs font-semibold text-surface-800">{message.sources[0].url ? 'Repository sources (' + message.sources.length + ')' : 'Guide sources (' + message.sources.length + ')'}</summary>
            <ol className="space-y-1 text-xs">
              {message.sources.map((source, index) => <li key={source.url || source.title}>
                {source.url ? <a className="block break-words rounded-md border border-surface-200 bg-surface-paper px-2.5 py-2 font-mono text-brand-800 hover:underline" href={source.url} target="_blank" rel="noreferrer">[{index + 1}] {source.title}</a>
                  : <details><summary className="cursor-pointer py-1 text-brand-800">[{index + 1}] {source.title}</summary><p className="py-1 leading-5">{source.text}</p></details>}
              </li>)}
            </ol>
            </details>
          </div>
        )}
        {isStreaming && (
          <span aria-hidden="true" className="ml-1 inline-block h-4 w-0.5 bg-brand-500 align-middle" />
        )}
      </div>
    </div>
  );
}

ChatMessage.propTypes = {
  message: PropTypes.object.isRequired,
  isStreaming: PropTypes.bool
};

/**
 * Main ChatPanel Component
 */
const helpQuestions = [
  'How do I open a private repository?',
  'Why are commits missing after sync?',
  'How do I check for merge conflicts?',
  'Can I use a local model?',
].map(text => ({ text, icon: 'target' }));

function ChatPanel({ repoData, active, draft, snapshotOnly = false }) {
  const [help, setHelp] = useState(!repoData);
  const [options, setOptions] = useState({ provider: repoData ? 'ollama' : 'guide' });
  const catalog = useModelCatalog(active && options.provider === 'ollama');
  const ready = modelReady(options, catalog);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const scrollRef = useRef(null);
  const request = useRef(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (draft?.sha) {
      if (request.current) {
        request.current.abort();
        request.current = null;
        setIsStreaming(false);
        clearChat();
      }
      if (help) switchScope(false);
      setInput('What should I check in commit ' + draft.sha + '?');
    }
  }, [draft]);

  const smartSuggestions = useMemo(() => help ? helpQuestions : generateSmartSuggestions(repoData), [help, repoData]);

  useEffect(() => {
    const scrollArea = scrollRef.current;
    if (scrollArea) scrollArea.scrollTop = scrollArea.scrollHeight;
  }, [messages, streamingText, active]);

  const handleSend = async (text) => {
    const messageText = text || input.trim();
    if (!ready || !messageText || isStreaming) return;

    const userMessage = { role: 'user', content: messageText };
    const updatedMessages = [...messages.filter(item => !item.isError), userMessage];
    if (options.provider === 'ollama' && !options.model) setOptions({ ...options, model: catalog.data.preferred });
    setMessages(updatedMessages);
    setInput('');
    setIsStreaming(true);
    setStreamingText('');
    const controller = new AbortController();
    request.current = controller;

    try {
      const result = await sendChatMessage(
        updatedMessages,
        help ? null : repoData.meta.fullName || repoData.meta.owner + '/' + repoData.meta.name,
        (_chunk, accumulated) => {
          setStreamingText(accumulated);
        },
        controller.signal,
        options.provider === 'ollama' ? { ...options, model: options.model || catalog.data.preferred } : options,
        snapshotOnly,
      );

      if (request.current !== controller) return;
      setMessages(prev => [...prev, { role: 'assistant', content: result.answer, sources: result.sources }]);
      setStreamingText('');
    } catch (error) {
      if (request.current !== controller) return;
      setInput(messageText);
      setMessages(prev => [...prev.slice(0, -1), {
        role: 'assistant',
        content: controller.signal.aborted ? 'Response stopped. You can edit your question and send it again.' : error.message,
        isError: true
      }]);
      setStreamingText('');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setIsStreaming(false);
      }
    }
  };

  const clearChat = () => {
    setMessages([]);
    setStreamingText('');
  };
  function switchScope(nextHelp) {
    setHelp(nextHelp);
    setOptions({ provider: nextHelp ? 'guide' : 'ollama' });
    clearChat();
    setInput('');
  }
  const latestSources = messages.at(-1)?.sources ?? [];

  return (
    <div className="min-w-0 space-y-5">
      {repoData && <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title"><span className="lg:hidden">Ask respro</span><span className="hidden lg:inline">Repository assistant</span></h1>
        <nav className="view-tabs" aria-label="Question topic">
          <button type="button" className="view-tab" disabled={isStreaming} aria-pressed={!help} onClick={() => help && switchScope(false)}>Repository</button>
          <button type="button" className="view-tab" disabled={isStreaming} aria-pressed={help} onClick={() => !help && switchScope(true)}>Respro help</button>
        </nav>
      </header>}
      <div className={repoData ? 'grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : 'min-w-0'}>
        <div className="min-w-0 space-y-3">
        <ChatModelPicker options={options} catalog={catalog} help={help} disabled={isStreaming}
          change={next => {
            if (next.provider !== options.provider || next.model !== options.model || next.apiKey !== options.apiKey) clearChat();
            setOptions(next);
          }} />
        {messages.length > 0 && <p className="text-xs text-surface-600">Changing topic, provider, key or model starts a fresh chat.</p>}
        <section aria-label={help ? 'Website help' : 'Repository chat'} className="premium-card flex h-[min(36rem,60dvh)] min-h-[23rem] min-w-0 flex-col overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-surface-200 px-4 py-2.5">
            <h2 className="section-title">{help ? 'Using Respro' : 'Conversation'}</h2>
            {isStreaming ? (
              <button type="button" className="btn-secondary" onClick={() => request.current?.abort()}>Stop response</button>
            ) : messages.length > 0 && <button type="button" className="btn-ghost" onClick={() => { clearChat(); setInput(''); setOptions(({ provider, model }) => ({ provider, model })); }}>Clear chat</button>}
          </div>

          <div ref={scrollRef} role="log" aria-label="Chat messages" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
            {/* Empty state with suggestions */}
            {messages.length === 0 && !isStreaming && (
              <div className="space-y-4">
                <div className="py-1">
                  <p className="text-sm text-surface-500">
                    {help ? 'What would you like to do?' : snapshotOnly ? 'Ask about the public README, commits, branches and pull requests.' : 'Ask about commits, pull requests or indexed files in this repository.'}
                  </p>
                </div>
            
                <div className="divide-y divide-surface-200 border-y border-surface-200">
                  {smartSuggestions.map((suggestion, i) => (
                    <button
                      key={i}
                      onClick={() => ready ? handleSend(suggestion.text) : setInput(suggestion.text)}
                      className="group flex w-full items-center gap-3 px-1 py-3 text-left text-sm hover:bg-surface-100"
                    >
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center text-brand-800">
                        <SuggestionIcon type={suggestion.icon} />
                      </div>
                      <span className="text-surface-700 group-hover:text-surface-900">{suggestion.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Message list */}
            {messages.map((msg, i) => (
              <ChatMessage key={i} message={msg} />
            ))}

            {/* Streaming response */}
            {isStreaming && streamingText && (
              <div aria-hidden="true"><ChatMessage message={{ role: 'assistant', content: streamingText }} isStreaming /></div>
            )}

            {/* Loading indicator */}
            {isStreaming && !streamingText && (
              <div className="flex justify-start">
                <div className="rounded-lg px-4 py-3 bg-surface-100">
                  <div className="flex items-center gap-2">
                    <span aria-hidden="true" className="h-3 w-3 animate-spin rounded-full border border-brand-300 border-t-brand-600" />
                    <span className="text-xs text-surface-500">Writing a response…</span>
                  </div>
                </div>
              </div>
            )}

          </div>

          {/* Input area */}
          <form onSubmit={event => { event.preventDefault(); handleSend(); }} className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-surface-200 p-3 sm:p-4">
              <label htmlFor="repository-question" className="col-span-2 block text-sm font-semibold">{help ? 'Ask about Respro' : 'Ask about this repository'}</label>
              <input
                id="repository-question"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                aria-label={help ? 'Ask about Respro' : 'Ask a question about this repository'}
                placeholder="Ask a question..."
                maxLength={3500}
                disabled={isStreaming}
                className="input-primary min-w-0"
              />
              <button
                type="submit"
                disabled={isStreaming || !input.trim() || !ready}
                className="btn-primary lg:min-h-11" aria-label="Send question"
              >
                Send
              </button>
          </form>
        </section>
        </div>
        {repoData && (help ? <aside className="review-column space-y-2 pt-5">
          <h2 className="section-title">About the guide</h2>
          <p className="text-sm leading-6 text-surface-600">This mode uses Respro instructions only. Switch to Repository to ask about {repoData.meta.fullName}.</p>
        </aside> : <aside className="review-column space-y-4">
          <div className="hidden lg:block"><BranchActivity repoData={repoData} /></div>
          <section className="premium-card min-w-0 space-y-3 p-4 sm:p-5">
            <h2 className="section-title">Repository sources</h2>
            <div className="rounded-lg bg-surface-100 p-3 text-sm text-surface-700">
              <p className="font-mono text-xs">GitHub snapshot</p>
              <p className="mt-1 break-words text-xs">{[repoData.meta.defaultBranch, repositoryTime(repoData.fetchedAt)].filter(Boolean).join(' · ') || 'Snapshot timestamp unavailable'}</p>
            </div>
            {latestSources.length ? <ul className="space-y-2">
              {latestSources.map((source, index) => <li key={source.url}><a className="block break-words rounded-lg bg-surface-100 p-3 font-mono text-xs text-brand-800 hover:underline" href={source.url} target="_blank" rel="noreferrer">[{index + 1}] {source.title}</a></li>)}
            </ul> : <p className="text-xs leading-5 text-surface-600">Citations from an answer will open the referenced revisions.</p>}
          </section>
        </aside>)}
      </div>
    </div>
  );
}

ChatPanel.propTypes = {
  active: PropTypes.bool,
  snapshotOnly: PropTypes.bool,
  draft: PropTypes.shape({ sha: PropTypes.string }),
  repoData: PropTypes.shape({
    meta: PropTypes.object.isRequired,
    commits: PropTypes.array,
    branches: PropTypes.array,
    pullRequests: PropTypes.array,
    issues: PropTypes.array,
    contributors: PropTypes.array,
    blockers: PropTypes.array
  })
};

export default ChatPanel;
