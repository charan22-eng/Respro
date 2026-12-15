const guide = [
  ['Getting started', 'hello hi welcome respro website purpose features overview introduction start beginner use platform',
    'Respro helps you understand changes in a GitHub repository. Paste a GitHub URL or owner/repo on the home page and choose Analyze repository. Start in Overview for recent commits and open pull requests. Try the example repository before signing in.'],
  ['Opening a repository', 'analyze analyse add open url switch change connect import load github repo',
    'Paste a GitHub repository URL or owner/repo into the home page and choose Analyze repository. To switch projects, select the repository name in the sidebar or open Menu on a phone. Public repositories open without signing in.'],
  ['Private repositories and access', 'private permissions authorize login signin install sign in account denied 403 404 collaborator',
    'Sign in with GitHub using an account with access, then install the Respro GitHub App for the private repository. Ask the owner to grant repository access if it is missing. A public snapshot does not grant access to team tools.'],
  ['Missing commits and sync', 'slow stuck empty missing no commits analyzing retry refreshing refresh sync wait time history old rate limit 90 days',
    'The first sync may take time. Check the sync message and the last snapshot time. GitHub rate limits trigger automatic retries. Choose Refresh to request newer data. The snapshot covers up to 90 days on the default branch. For older changes, follow the full history link on an empty timeline or open GitHub.'],
  ['Exploring activity', 'branch branches recent commits activity timeline search filter graph sha history author changes',
    'Open Activity → Commits. Select a dot to inspect a revision. Search by commit message, SHA, branch or author. Author and branch filters appear when there are multiple choices. Expand graph opens a larger view.'],
  ['Commit analysis and playbook', 'diff inspect analyzer analyse commit explanation playbook summary revision',
    'Collaborators can select Analyze beside a revision in Activity. Check the summary against the exact diff on GitHub. Activity → Playbook contains recorded change summaries. An unavailable AI model does not prevent browsing synced commits.'],
  ['Reviewing pull requests', 'pull request pr review queue conflicts collision merge overlapping files',
    'Open Team operations → Review queue to filter open pull requests, requests awaiting review or confirmed conflicts. Open Collaboration → Collision radar for file overlap. Shared files alone do not establish a merge conflict. Recheck when either revision changes.'],
  ['Using the task board', 'tasks task add kanban board todo ticket assign deadline drag move edit create due',
    'Sign in as a collaborator and open Tasks. Create or open a task to edit its title, owner and deadline. Drag the handle to another lane, or press Space on the handle, use arrow keys and press Space to drop. Escape cancels.'],
  ['Insights and metrics', 'insights statistics health metrics delivery export csv charts heatmap trends',
    'Open Insights to switch between 7, 30 and 90 days and inspect coverage. Team operations shows observed review and delivery metrics. Use Download metrics CSV where available. Missing coverage can affect totals.'],
  ['Integrations', 'slack digest projects issue integration settings notifications',
    'Open Team operations → Integrations. Administrators manage available integrations. Preview the Slack digest from Review queue. Delivery requires a configured Slack webhook for the repository. GitHub issue and Project actions depend on the installation permissions.'],
  ['Choosing an answer source', 'model local ollama cloud api key gemini openai claude chatbot llm assistant chat download',
    'In Ask respro, choose an answer source. The Respro guide needs no API key. For a downloaded model, run Ollama on the server, install a chat model with ollama pull llama3.2:3b and refresh the list. For OpenAI, Gemini or Claude, enter your provider model ID and API key and confirm sharing before sending. The picker affects this chat only.'],
  ['Asking about repository code', 'rag sources files citation code index indexing repository question answers',
    'Open a repository, choose Ask respro → Repository and select a model. Public questions use the GitHub snapshot. For code excerpts, a workspace administrator must enable code indexing in Team operations → Integrations. Indexed coverage is limited. Check file links and revision IDs before acting on an answer.'],
  ['Changing appearance', 'light dark theme color appearance display mode',
    'Use the sun or moon control in the header to change themes. On a small workspace screen, open Menu to find the theme control. Your browser remembers the preference.'],
].map(([title, keywords, text]) => ({ title, keywords, text }));

const stop = new Set('i me my do does can how where why which what when to it is in at a the on and of are for have you your this that from show tell about please with get respro use using'.split(' '));
function words(text) {
  return [...new Set((text.toLowerCase().match(/[a-z0-9]+/g) || []).filter(word => !stop.has(word)))];
}

export function findHelp(query) {
  const terms = words(query);
  if (!terms.length && /respro/i.test(query)) return [{ title: guide[0].title, text: guide[0].text }];
  return guide.map(entry => {
    const title = words(entry.title);
    const keywords = words(entry.keywords);
    const body = words(entry.text);
    const specific = terms.some(term => ['private', 'permissions', 'login', 'signin', 'denied', '403', '404'].includes(term));
    const priority = specific && keywords.includes('private') ? 10 : 0;
    const score = priority + terms.reduce((sum, term) => sum + (title.includes(term) ? 6 : keywords.includes(term) ? 4 : body.includes(term) ? 1 : 0), 0);
    return { ...entry, score };
  }).filter(item => item.score >= 4).sort((a, b) => b.score - a.score).slice(0, 3)
    .map(({ title, text }) => ({ title, text }));
}
