import { useEffect, useId, useRef, useState } from "react";
import type { UserSearchResult } from "../../types/analytics";
import { searchUsers } from "../../utils/statisticsQueries";
import { useUserStats } from "../Profiles/UserStatsContext";
import "./UserSearch.css";

const DEBOUNCE_MS = 250;

/** Results for one query; anything for an older query is stale and not shown. */
type SearchState =
    | { query: string; status: "ready"; results: UserSearchResult[] }
    | { query: string; status: "error" };

export default function UserSearch() {
    const { openUser } = useUserStats();
    const [query, setQuery] = useState("");
    const [search, setSearch] = useState<SearchState | null>(null);
    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const listId = useId();

    const trimmed = query.trim();

    useEffect(() => {
        if (!trimmed) return;
        const controller = new AbortController();

        const timer = window.setTimeout(() => {
            searchUsers(trimmed, controller.signal)
                .then((results) => setSearch({ query: trimmed, status: "ready", results }))
                .catch((err) => {
                    if (controller.signal.aborted) return;
                    console.error("User search failed:", err);
                    setSearch({ query: trimmed, status: "error" });
                });
        }, DEBOUNCE_MS);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [trimmed]);

    const current = search && search.query === trimmed ? search : null;
    const results = current?.status === "ready" ? current.results : [];
    const loading = trimmed !== "" && current === null;
    const showDropdown = open && trimmed !== "";
    const active = Math.min(activeIndex, results.length - 1);

    const pick = (user: UserSearchResult) => {
        openUser(user.user_id, user.user_name, user.profile_image_url);
        setQuery("");
        setOpen(false);
        inputRef.current?.blur();
    };

    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        switch (e.key) {
            case "ArrowDown":
                e.preventDefault();
                setOpen(true);
                if (results.length > 0) setActiveIndex((active + 1) % results.length);
                break;
            case "ArrowUp":
                e.preventDefault();
                setOpen(true);
                if (results.length > 0) setActiveIndex((active - 1 + results.length) % results.length);
                break;
            case "Enter":
                if (showDropdown && active >= 0 && results[active]) {
                    e.preventDefault();
                    pick(results[active]);
                }
                break;
            case "Escape":
                if (showDropdown) {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpen(false);
                } else if (query) {
                    setQuery("");
                }
                break;
        }
    };

    return (
        <div className="user-search">
            <svg className="user-search__icon" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.6" />
                <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <input
                ref={inputRef}
                className="user-search__input"
                type="text"
                enterKeyHint="search"
                placeholder="Find a player…"
                autoComplete="off"
                spellCheck={false}
                role="combobox"
                aria-label="Search players"
                aria-autocomplete="list"
                aria-expanded={showDropdown}
                aria-controls={listId}
                aria-activedescendant={showDropdown && active >= 0 ? `${listId}-${active}` : undefined}
                value={query}
                onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIndex(0);
                    setOpen(true);
                }}
                onFocus={() => setOpen(true)}
                // Clicking anywhere outside (or tabbing away) closes the dropdown.
                onBlur={() => setOpen(false)}
                onKeyDown={onKeyDown}
            />

            {showDropdown && (
                // Keep focus in the input so clicking inside the dropdown doesn't close it.
                <div className="user-search__dropdown" onMouseDown={(e) => e.preventDefault()}>
                    {loading ? (
                        <div className="user-search__status">
                            <div className="spinner user-search__spinner" />
                            Searching…
                        </div>
                    ) : current?.status === "error" ? (
                        <div className="user-search__status user-search__status--error">Search failed, try again</div>
                    ) : results.length === 0 ? (
                        <div className="user-search__status">No players found</div>
                    ) : null}

                    <ul id={listId} role="listbox" aria-label="Players" className="user-search__list">
                        {results.map((user, index) => (
                            <li
                                key={user.user_id}
                                id={`${listId}-${index}`}
                                role="option"
                                aria-selected={index === active}
                                className={`user-search__option${index === active ? " user-search__option--active" : ""}`}
                                onMouseEnter={() => setActiveIndex(index)}
                                onClick={() => pick(user)}
                            >
                                <img className="user-search__avatar" src={user.profile_image_url ?? "/default-pfp.jpg"} alt="" />
                                <span className="user-search__name">{user.user_name}</span>
                                <span className="user-search__count">
                                    {user.predictions_count} {user.predictions_count === 1 ? "bet" : "bets"}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}
