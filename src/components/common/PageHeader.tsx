import type { ReactNode } from "react";
import PageBreadcrumb from "./PageBreadCrumb";

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** List / settings pages: a link to another page (gear, "← back"). Form pages: the save buttons (give the group `w-full sm:w-auto sm:self-start`). */
  actions?: ReactNode;
  /** a list page that needs the first phone screen for its rows: below md only the title stays (no breadcrumb trail, no description row) */
  compactOnMobile?: boolean;
}

// Page title + breadcrumb, then a one-sentence description with `actions` at its right (ADR rule 14).
// The row only wraps when `actions` asks for the whole width (a button group on a phone): the description is
// `flex-1 min-w-0`, so its basis is 0 and a gear / link always stays on the same line, at the right.
const PageHeader: React.FC<PageHeaderProps> = ({ title, description, actions, compactOnMobile = false }) => (
  <>
    <PageBreadcrumb pageTitle={title} hideTrailOnMobile={compactOnMobile} />
    {(description || actions) && (
      <div className={`-mt-4 mb-6 ${compactOnMobile ? "hidden md:flex" : "flex"} flex-wrap items-center justify-between gap-x-2 gap-y-4`}>
        <div className="min-w-0 flex-1 text-sm text-gray-500 dark:text-gray-400">{description}</div>
        {actions}
      </div>
    )}
  </>
);

export default PageHeader;
