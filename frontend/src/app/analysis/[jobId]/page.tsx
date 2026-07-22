export default async function AnalysisProgressPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;

  return (
    <main className="flex min-h-screen flex-col gap-4 p-8">
      <h1 className="text-2xl font-semibold">Analyzing your repositories</h1>
      <p className="text-zinc-600 dark:text-zinc-400">Job: {jobId}</p>
      {/* TODO: live progress (poll job status / websocket) for pass 1 + pass 2 */}
    </main>
  );
}
