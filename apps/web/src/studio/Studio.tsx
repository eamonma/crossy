// The Studio (/studio): making crosswords. An empty page for now, behind the studio feature
// (ANALYTICS.md, "Feature flags"). App loads this module only for an account that has it, so
// everything the Studio needs is imported from here down and nothing outside imports it.
import { Copy } from "@crossy/copy/studio";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { PageTitle } from "../ui/primitives";

export default function Studio() {
  return (
    <div className="h-full min-w-0 p-4 md:p-3 md:pl-0">
      <div className="flex h-full flex-col overflow-hidden rounded-3 border border-border bg-panel shadow-sm">
        {/* The sidebar toggle, anchored as on home. Desktop only; the phone header owns it there. */}
        <div className="hidden shrink-0 px-3 pt-2 md:block">
          <SidebarTrigger />
        </div>
        <div className="px-4 pt-4 md:pt-2">
          <PageTitle>{Copy.studio.title}</PageTitle>
        </div>
      </div>
    </div>
  );
}
