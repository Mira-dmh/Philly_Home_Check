export default function SourceLink({ href, children }) {
  return (
    <p className="source-link">
      Source:{' '}
      <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
    </p>
  );
}
