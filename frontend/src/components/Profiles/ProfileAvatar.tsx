import { useContext } from "react";
import { ProfileContext, useProfile } from "./ProfileContext";
import { useUserStats } from "./UserStatsContext";
import "./ProfileAvatar.css";

type ProfileAvatarProps = {
    userId: string | number;
    userName: string;
    imageUrl: string | null | undefined;
    className: string;
};

/**
 * A user's profile picture. On the analytics page it is a button that opens the user's stats dialog.
 * Shows a spinning ring while the profile is being refreshed from Twitch.
 */
export function ProfileAvatar({ userId, userName: fallbackName, imageUrl: fallbackImage, className }: ProfileAvatarProps) {
    const { pending } = useContext(ProfileContext);
    const { available, openUser } = useUserStats();
    const { userName, imageUrl } = useProfile(userId, fallbackName, fallbackImage);
    const img = <img className={className} src={imageUrl ?? "/default-pfp.jpg"} alt="" />;

    if (!available) {
        return img;
    }

    const isPending = pending.has(String(userId));

    return (
        <button
            type="button"
            className={`avatar-button${isPending ? " avatar-button--pending" : ""}`}
            title={`Show ${userName}'s stats`}
            aria-label={`Show ${userName}'s stats`}
            onClick={() => openUser(userId, userName, imageUrl)}
        >
            {img}
            <span className="avatar-button__icon" aria-hidden="true">
                <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor">
                    <rect x="2" y="8" width="3" height="6" rx="1" />
                    <rect x="6.5" y="4" width="3" height="10" rx="1" />
                    <rect x="11" y="1.5" width="3" height="12.5" rx="1" />
                </svg>
            </span>
        </button>
    );
}

/** A user's display name, updated live when their profile is refreshed. Opens their stats on the analytics page. */
export function ProfileName({ userId, userName: fallbackName, className }: { userId: string | number; userName: string; className: string }) {
    const { userName } = useProfile(userId, fallbackName, null);
    const { available, openUser } = useUserStats();

    if (!available) {
        return (
            <div className={className} title={userName}>
                {userName}
            </div>
        );
    }

    return (
        <button type="button" className={`${className} name-button`} title={`Show ${userName}'s stats`} onClick={() => openUser(userId, userName)}>
            {userName}
        </button>
    );
}
