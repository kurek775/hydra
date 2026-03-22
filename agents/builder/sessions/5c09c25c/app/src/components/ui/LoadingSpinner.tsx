/* Loading spinner with configurable size */

interface LoadingSpinnerProps {
  size?: "sm" | "md" | "lg";
}

const spinnerSizes = {
  sm: "h-4 w-4",
  md: "h-8 w-8",
  lg: "h-12 w-12",
};

export default function LoadingSpinner({ size = "md" }: LoadingSpinnerProps) {
  return (
    <div className="flex items-center justify-center py-8">
      <div
        className={`animate-spin rounded-full border-2 border-slate-200 border-t-indigo-600 ${spinnerSizes[size]}`}
        role="status"
        aria-label="Loading"
      />
    </div>
  );
}
