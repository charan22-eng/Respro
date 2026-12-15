import PropTypes from 'prop-types';
import { useQuery } from '@tanstack/react-query';
import { listChatModels, githubLoginUrl } from '../utils/api';

const hosted = {
  openai: { label: 'OpenAI', model: 'gpt-4.1-mini' },
  gemini: { label: 'Google Gemini', name: 'Gemini', model: 'gemini-3.1-flash-lite' },
  claude: { label: 'Anthropic Claude', name: 'Claude', model: 'claude-haiku-4-5' },
};

export function useModelCatalog(active) {
  return useQuery({
    queryKey: ['chatModels'], queryFn: ({ signal }) => listChatModels(signal),
    enabled: active, retry: false, staleTime: 30000, refetchOnWindowFocus: false,
  });
}

export function modelReady(options, catalog) {
  if (options.provider === 'guide') return true;
  if (options.provider === 'ollama') return Boolean(catalog.data?.models?.includes(options.model || catalog.data?.preferred));
  return Boolean(options.model?.trim() && options.apiKey?.trim() && options.consent);
}

export default function ChatModelPicker({ options, change, catalog, help, disabled }) {
  const { provider, model, apiKey, consent } = options;
  const { data, isFetching, refetch } = catalog;
  const cloud = hosted[provider];
  const available = data?.models || [];
  const current = model || data?.preferred;
  const field = 'input-primary min-w-0 py-1.5 text-base sm:text-sm';
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3">
      <legend className="sr-only">Model settings</legend>
      <div className={provider === 'ollama' ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-1 sm:gap-2' : 'flex flex-wrap items-end gap-2'}>
        <label className="min-w-0 flex-[1_1_10rem] text-xs font-medium text-surface-700">
          Answer source
          <select className={field + ' mt-1 text-sm'} value={provider}
            onChange={event => {
              const next = event.target.value;
              change({ provider: next, model: hosted[next]?.model });
            }}>
            {help && <option value="guide">Respro guide</option>}
            <option value="ollama">Ollama · local</option>
            {Object.entries(hosted).map(([id, entry]) => <option key={id} value={id}>API · {entry.name || entry.label}</option>)}
          </select>
        </label>
        {provider === 'ollama' && <>
          <label className="min-w-0 flex-[1_1_10rem] text-xs font-medium text-surface-700">
            Installed model
            <select className={field + ' mt-1 font-mono text-sm'} value={available.includes(current) ? current : ''} disabled={!available.length}
              onChange={e => change({ provider, model: e.target.value })}>
              {!available.includes(current) && <option value="">{isFetching ? 'Checking…' : 'Choose a model'}</option>}
              {available.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>
          <button type="button" className="icon-button w-8 sm:w-11" title="Refresh models" aria-label="Refresh models" disabled={isFetching} onClick={() => refetch()}>
            <svg className={isFetching ? 'animate-spin' : ''} width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <path d="M20 5v6h-6M4 19v-6h6M20 11a8 8 0 0 0-15-3M4 13a8 8 0 0 0 15 3"/>
            </svg>
          </button>
        </>}
        {cloud && <label className="min-w-0 flex-[1_1_10rem] text-xs font-medium text-surface-700">
          Model ID
          <input className={field + ' mt-1 font-mono'} value={model || ''} maxLength={120} spellCheck={false}
            onChange={event => change({ ...options, model: event.target.value, consent: false })} />
        </label>}
      </div>
      {provider === 'guide' && <p className="text-xs text-surface-600">Search the built-in guide without signing in or using an API key.</p>}
      {provider === 'ollama' && !isFetching && !available.length && <p role="status" className="text-sm text-surface-700">
        {data?.signInRequired ? <a href={githubLoginUrl()} className="underline">Sign in to use Ollama</a>
          : data?.online ? 'Install a chat model with ollama pull llama3.2:3b, then refresh models.'
            : 'Start Ollama on the Respro server and refresh models, or select an API provider.'}
      </p>}
      {cloud && <>
        <label className="block text-xs font-medium text-surface-700">
          {cloud.label} API key
          <input type="password" autoComplete="off" spellCheck={false} maxLength={1024}
            placeholder="Enter your key" className={field + ' mt-1'} value={apiKey || ''}
            onChange={event => change({ ...options, apiKey: event.target.value.trim() })} />
        </label>
        <p className="text-xs leading-5 text-surface-600">Respro forwards the key with each request and keeps it in this tab’s memory only. Provider charges may apply.</p>
        <label className="flex items-start gap-2 text-sm leading-5">
          <input type="checkbox" className="mt-1 shrink-0 accent-brand-600" checked={Boolean(consent)}
            onChange={event => change({ ...options, consent: event.target.checked })} />
          Send this chat and {help ? 'guide excerpts' : 'repository data, including available code excerpts'} to {cloud.label}.
        </label>
      </>}
    </fieldset>
  );
}

ChatModelPicker.propTypes = {
  options: PropTypes.object.isRequired, change: PropTypes.func.isRequired, catalog: PropTypes.object.isRequired,
  help: PropTypes.bool, disabled: PropTypes.bool,
};
