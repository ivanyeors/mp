"use client";

import { CircleHelp, PictureInPicture2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { openGuide, openGuideTask } from "@/lib/admin-docs/card-store";

export function FollowAlongButton({ guide, task, title }: { guide: string; task: string; title: string }) {
    return (
        <Button variant="secondary" size="sm" onClick={() => openGuideTask(guide, task)} aria-label={`Follow along: ${title}`}>
            <PictureInPicture2 aria-hidden="true" />
            Follow along
        </Button>
    );
}

export function KeepGuideButton({ guide }: { guide: string }) {
    return (
        <Button variant="outline" onClick={() => openGuide(guide)}>
            <PictureInPicture2 aria-hidden="true" />
            Keep this guide beside me
        </Button>
    );
}

export function GuideHelpButton({ guide, page }: { guide: string; page: string }) {
    return (
        <Button variant="ghost" size="icon" onClick={() => openGuide(guide)} aria-label={`Help with ${page}`} title={`Help with ${page}`}>
            <CircleHelp aria-hidden="true" />
        </Button>
    );
}
