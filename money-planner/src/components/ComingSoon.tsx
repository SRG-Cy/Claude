export default function ComingSoon({ title, blurb }: { title: string; blurb: string }) {
  return (
    <section className="mx-auto max-w-2xl p-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">{blurb}</p>
      <p className="mt-6 rounded-lg border border-dashed border-zinc-300 p-4 text-sm text-zinc-500 dark:text-zinc-400 dark:border-zinc-700">
        Not built yet. The calculation engine for this tab is in place and tested.
      </p>
    </section>
  );
}
