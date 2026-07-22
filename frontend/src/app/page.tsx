export default function ConnectPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-3xl font-semibold">GitHub Portfolio Analyzer</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        Connect your GitHub account to find your strongest projects.
      </p>
      {/* TODO: GitHub App OAuth connect button -> GET {NEXT_PUBLIC_API_URL}/auth/github */}
    </main>
  );
}
