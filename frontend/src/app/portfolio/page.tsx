import PortfolioClient from './portfolio-client';

export default async function PortfolioPage({
  searchParams,
}: {
  searchParams: Promise<{ jobId?: string }>;
}) {
  const { jobId } = await searchParams;
  return <PortfolioClient jobId={jobId ?? null} />;
}
