import { useId, useState } from 'react';
import PropTypes from 'prop-types';
import GitHubIcon from './GitHubIcon';

function RepoInput({ onSubmit, isLoading, initialValue = '', inline = false }) {
  const id = useId();
  const [inputValue, setInputValue] = useState(initialValue);
  const value = inputValue.trim();

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!value) {
      event.currentTarget.elements.repository.focus();
      return;
    }
    if (!isLoading) onSubmit(value);
  };

  return (
    <form onSubmit={handleSubmit} className={inline ? 'connect-form' : 'space-y-3'}>
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className={inline ? 'sr-only' : 'mb-2 block text-sm font-semibold text-surface-800'}>
          GitHub repository <span className="sr-only">URL or owner/repository</span>
        </label>
        <div className="relative">
          <GitHubIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-500" />
          <input
            id={id}
            name="repository"
            type="text"
            value={inputValue}
            onChange={(event) => setInputValue(event.target.value)}
            placeholder={inline ? 'GitHub URL or owner/repo' : 'owner/repository'}
            className="input-primary pl-9 font-mono sm:text-xs"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            required
            disabled={isLoading}
          />
        </div>
      </div>
      <button
        type="submit"
        disabled={isLoading || (!inline && !value)}
        className={inline ? 'btn-primary' : 'btn-primary w-full sm:w-auto'}
      >
        {isLoading ? 'Opening…' : 'Analyze repository'}
        {inline && <span aria-hidden="true" className="text-lg leading-none">→</span>}
      </button>
    </form>
  );
}

RepoInput.propTypes = {
  onSubmit: PropTypes.func.isRequired,
  isLoading: PropTypes.bool,
  initialValue: PropTypes.string,
  inline: PropTypes.bool,
};

export default RepoInput;
