import DashboardClient from "@/components/DashboardClient";
import dashboardData from "@/data/dashboardData.json";

export default function HomePage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return <DashboardClient data={dashboardData as any} />;
}
