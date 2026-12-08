import { useMemo, useState } from "react";
import { withBaseURL } from "../utils/withBaseURL";
import AccountMenu from "./AccountMenu";
import Search, { type ExternalSearchLink } from "./Search";

function classNames(classes: { [key: string]: boolean }) {
  return Object.entries(classes)
    .filter(([, v]) => v)
    .map(([k]) => k)
    .join(" ");
}

export default function Navigation({
  nav_data,
  page_info,
}: {
  nav_data: NavDataType;
  page_info: any;
}) {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const externalLinks = useMemo(
    () => collectExternalLinks(nav_data),
    [nav_data],
  );
  const [selectedDropDownIndex, setSelectedDropDownIndex] = useState<
    number | null
  >(null);

  return (
    <div id="navigation">
      <nav className="ieeevis-nav flex flex-start justify-between md:justify-start items-center">
        {/* vis logo and link to homepage */}
        <div className="logo--nav flex-none text-lg text-red-700 p-4 md:p-2 lg:p-4">
          <a href={withBaseURL(`/welcome`)}>
            <img
              src={withBaseURL(`/assets/vis2027_logo_white.svg`)}
              alt="VIS 2027"
            />
          </a>
        </div>

        {/* menu button for phone mode */}
        <button
          className={
            "md:hidden flex-end p-4  hamburger_menu font-display font-bold text-lg"
          }
          onClick={() => {
            setIsExpanded(!isExpanded);
          }}
        >
          Menu <i className="material-icons align-middle">menu</i>
        </button>

        <div
          className={`menu hidden md:flex md:justify-end ${isExpanded ? "menu--expanded" : ""}`}
        >
          {/* Account buttons and search: first in the mobile menu, where this
              wrapper is a plain block and the children hold their own padding.
              The md: classes are needed for the desktop nav: without md:flex
              the two would stack vertically, and md:order-last puts the row at
              the right-hand end of the menu. */}
          <div className="md:order-last md:flex md:h-full md:items-center">
            {/* <AccountMenu /> */}
            <Search externalLinks={externalLinks} />
          </div>

          {/* Blog item */}
          {nav_data.blog.display && (
            <div>
              <button
                className={classNames({
                  "menu_item font-display text-lg md:text-base lg:text-lg px-8 md:px-4 lg:px-4 mx-0 lg:mx-2 py-4 md:py-6 border-b-2 border-primary-200 ": true,
                  "menu_item--is-active": page_info?.title === "Blog",
                })}
                tabIndex={0}
                role="menuitem"
              >
                <a
                  className="whitespace-nowrap"
                  href={withBaseURL(nav_data.blog.url)}
                >
                  {"Blog"}
                </a>
              </button>
            </div>
          )}

          {/* Other menu items */}
          {nav_data.menu.map(
            (nav, i) =>
              nav.display && (
                <div key={`nav-div-${i}`}>
                  <button
                    className={classNames({
                      "menu_item font-display text-lg md:text-base lg:text-lg px-8 md:pl-2 md:pr-1 lg:pl-4 lg:pr-2 mx-0 lg:mx-2 py-4 md:py-6 border-b-2 border-primary-200 ": true,
                      "menu_item--focused": selectedDropDownIndex === i,
                      "menu_item--is-active":
                        nav.dropdown === page_info?.active_nav,
                    })}
                    tabIndex={0}
                    role="menuitem"
                    key={`nav-item-${i}`}
                    onClick={() =>
                      setSelectedDropDownIndex(
                        selectedDropDownIndex === i ? null : i,
                      )
                    }
                  >
                    <span className="whitespace-nowrap">
                      {nav.dropdown}
                      <i className="material-icons align-middle">
                        {selectedDropDownIndex === i
                          ? "arrow_drop_down"
                          : "arrow_right"}
                      </i>
                    </span>
                  </button>

                  <div
                    className="dropdown"
                    role="menu"
                    aria-label="submenu"
                    hidden={selectedDropDownIndex !== i}
                    // :aria-hidden="[isAriaHidden]"
                    // :aria-expanded="[isAriaExpanded]"
                  >
                    {nav.sections.map((section, j) => (
                      <div
                        className="dropdown__section"
                        key={`section-item-${j}`}
                      >
                        {section.subsections.map((subsection, k) => (
                          <div
                            className="dropdown__subsection"
                            key={`subsection-item-${k}`}
                          >
                            {subsection.heading_url ? (
                              <a
                                className="dropdown__heading link--arrow"
                                href={withBaseURL(subsection.heading_url)}
                              >
                                {subsection.heading}
                              </a>
                            ) : (
                              <span className="dropdown__heading">
                                {subsection.heading}
                              </span>
                            )}

                            {subsection.description && (
                              <p className="dropdown__description">
                                {subsection.description}
                              </p>
                            )}

                            {subsection.columns && (
                              <div className="sm:flex sm:flex-row flex-col">
                                {subsection.columns.map((column, l) => (
                                  <ul
                                    className="flex-grow mt-4 md:mt-2"
                                    key={`column-item-${l}`}
                                  >
                                    {column.heading && (
                                      <li className="dropdown__heading text-gray-500">
                                        {column.heading}
                                      </li>
                                    )}

                                    {column.links.map((link, m) => (
                                      <li key={`link-item-${m}`}>
                                        {link.url ? (
                                          <a href={withBaseURL(link.url)}>
                                            {link.text}
                                          </a>
                                        ) : (
                                          <a
                                            className="dropdown__disabled"
                                            title="Content forthcoming."
                                          >
                                            {link.text}
                                          </a>
                                        )}

                                        {link.is_external && (
                                          <span>
                                            <i className="material-icons align-middle text-secondary !text-sm">
                                              open_in_new
                                            </i>
                                          </span>
                                        )}

                                        {link.is_new && (
                                          <span className="bg-accent-blue text-white text-sm mx-1 px-2 rounded-full">
                                            New
                                          </span>
                                        )}

                                        {link.description && (
                                          <p className="dropdown__description">
                                            {link.description}
                                          </p>
                                        )}
                                      </li>
                                    ))}
                                  </ul>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              ),
          )}
        </div>
      </nav>

      {/* The overlay when menu is expanded */}
      {selectedDropDownIndex !== null && (
        <div
          className="navigation__overlay"
          aria-hidden="true"
          onClick={() => setSelectedDropDownIndex(null)}
        ></div>
      )}
    </div>
  );
}

// Off-site destinations (VISAP, CLUSTER, challenges, …) that pagefind can't
// index, gathered from the nav so search can still link out to them.
function collectExternalLinks(nav_data: NavDataType): ExternalSearchLink[] {
  const byUrl = new Map<string, ExternalSearchLink>();

  for (const menu of nav_data.menu) {
    if (!menu.display) continue;
    for (const section of menu.sections) {
      for (const subsection of section.subsections) {
        for (const column of subsection.columns ?? []) {
          for (const link of column.links) {
            if (!link.is_external || !link.url) continue;
            const existing = byUrl.get(link.url);
            const context = [subsection.heading, column.heading]
              .filter(Boolean)
              .join(" ");
            if (existing) {
              existing.keywords += ` ${link.text} ${existing.text} ${context}`;
              // Prefer the described entry (e.g. "Events" over "Contribute").
              if (!existing.description && link.description) {
                existing.text = link.text;
                existing.description = link.description;
              }
            } else {
              byUrl.set(link.url, {
                text: link.text,
                url: link.url,
                description: link.description,
                keywords: context,
              });
            }
          }
        }
      }
    }
  }

  return [...byUrl.values()];
}

type NavDataType = {
  blog: SimpleLinkType;
  menu: NavMenuType[];
  registration: SimpleLinkType;
};

type SimpleLinkType = {
  display: boolean; //false,
  text: string; //"Register",
  url: string; //"/year/2025/info/registration/conference-registration"
};

type NavMenuType = {
  dropdown: string; //"Contribute",
  display: boolean; //true,
  sections: NavSectionType[];
};

type NavSectionType = {
  heading?: string; //"Get Involved"
  subsections: NavSubsectionType[];
};

type NavSubsectionType = {
  columns?: NavColumnType[];
  description?: string;
  heading: "Call for Participation";
  heading_url?: string; //"/year/2025/info/inclusion/code-of-conduct"
};

type NavColumnType = {
  heading: string; //"Submit Your Work",
  links: NavLinkType[];
};

type NavLinkType = {
  description?: string; //"Meet people for discussion and shared experiences"
  is_external?: boolean;
  is_new?: boolean; //false
  text: string; //"Papers",
  url: string; //"/year/2025/info/call-participation/call-for-participation",
};
