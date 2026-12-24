import { Suspense } from "react";
import { BlogTopics } from "../blog-topics";

export default function TopicsWhileFiltered({ params }: { params: Promise<{ lang: string }> }) {
    return (
        <Suspense fallback={<div className="mx-auto h-8 w-full max-w-md animate-pulse rounded-full bg-muted" />}>
            <BlogTopics params={params} />
        </Suspense>
    );
}
