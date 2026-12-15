import { useLayoutEffect, useRef } from 'react';
import PropTypes from 'prop-types';

export default function Dialog({ titleId, onClose, className = '', drawer = false, children }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    const invoker = document.activeElement;
    dialog.showModal();
    return () => {
      const restoreFocus = dialog.contains(document.activeElement);
      dialog.close();
      if (restoreFocus && invoker instanceof HTMLElement && invoker.isConnected && document.activeElement !== invoker) {
        invoker.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={'fixed overflow-hidden border-surface-200 bg-surface-paper p-0 text-surface-900 shadow-elevated backdrop:bg-black/50 ' + (drawer
        ? 'inset-y-0 left-auto right-0 m-0 h-dvh w-full max-h-none max-w-none border-l sm:max-w-[34rem] '
        : 'inset-0 m-auto h-fit w-[calc(100%-1.5rem)] max-h-[calc(100dvh-1.5rem)] rounded-lg border sm:w-[calc(100%-3rem)] ') + className}
    >
      {children}
    </dialog>
  );
}

Dialog.propTypes = {
  titleId: PropTypes.string.isRequired,
  onClose: PropTypes.func.isRequired,
  className: PropTypes.string,
  drawer: PropTypes.bool,
  children: PropTypes.node.isRequired,
};
