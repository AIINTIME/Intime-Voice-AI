import { PageLoader } from "@/components/ui/loader";

/** Shown by Next while a route segment inside the app shell is streaming in. */
export default function AppLoading() {
  return <PageLoader />;
}
