type Props = {
  requestStatus: "requested" | "approved" | "rejected" | null;
};

export function OrderRefundRequestStatus({ requestStatus }: Props) {
  if (requestStatus === "requested") {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950/30">
        <p className="font-medium">Refund request pending</p>
        <p className="mt-1 text-muted-foreground">
          Return the product in person. We will process your refund after staff confirm the return.
        </p>
      </div>
    );
  }

  if (requestStatus === "approved") {
    return (
      <div className="rounded-lg border p-4 text-sm">
        <p className="font-medium">Refund approved</p>
        <p className="mt-1 text-muted-foreground">Your refund is being processed.</p>
      </div>
    );
  }

  if (requestStatus === "rejected") {
    return (
      <div className="rounded-lg border p-4 text-sm">
        <p className="font-medium">Refund request declined</p>
        <p className="mt-1 text-muted-foreground">
          Contact support if you need help with this order.
        </p>
      </div>
    );
  }

  return null;
}
