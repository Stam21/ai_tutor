/** Title of a page, with an optional line of text and actions next to it. */
export function PageHead({
  title,
  text,
  h1,
  children,
}: {
  title: string;
  text?: string;
  h1?: React.Ref<HTMLHeadingElement>; // for pages that move the focus to their title
  children?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1 ref={h1} tabIndex={h1 ? -1 : undefined}>
          {title}
        </h1>
        {text && <p>{text}</p>}
      </div>
      {children}
    </div>
  );
}
