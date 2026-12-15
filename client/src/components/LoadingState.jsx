import logo from '../../favicon.svg';

function LoadingState() {
  return (
    <section className="premium-card w-full max-w-sm p-6 text-center sm:p-9">
      <img src={logo} alt="" className="mx-auto mb-5 h-11 w-11" />
      <div role="status">
        <h1 className="page-title">Opening repository</h1>
        <p className="mt-2 text-sm leading-6 text-surface-600">Checking access and looking for a GitHub snapshot.</p>
      </div>
      <div aria-hidden="true" className="mx-auto mt-5 h-6 w-6 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
    </section>
  );
}

export default LoadingState;
