export default async function ResultsPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;

  return (
    <main className="flex min-h-screen flex-col gap-4 p-8">
      <h1 className="text-2xl font-semibold">Top 10 results</h1>
      <p className="text-zinc-600 dark:text-zinc-400">Job: {jobId}</p>
      {/* TODO: sortable/filterable results grid with scores, stack tags, summaries */}
    </main>
  );
}
