/*
 * From Uiverse.io by vinodjangid07 - https://uiverse.io/vinodjangid07/light-cobra-86
 * MIT License, Copyright (c) vinodjangid07 (Vinod Jangid), vinodjangid07 (Vinod Jangid)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 */
import { useId, type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import styles from "./delete-button.module.css";

type DeleteButtonProps = Omit<ComponentProps<"button">, "children" | "aria-label" | "aria-labelledby" | "dangerouslySetInnerHTML"> & {
  label: string;
};

export function DeleteButton({ label, className, title = label, type = "button", ...props }: DeleteButtonProps) {
  const id = useId();
  const lidClip = `${id}-lid`;
  const binClip = `${id}-bin`;

  return (
    <button
      {...props}
      type={type}
      className={cn(styles.root, className)}
      aria-label={label}
      title={title}
      data-slot="delete-button"
    >
      <svg
        aria-hidden="true"
        fill="none"
        viewBox="0 0 69 14"
        className={cn(styles.icon, styles.lid)}
      >
        <g clipPath={`url(#${lidClip})`}>
          <path d="M20.8232 2.62734L19.9948 4.21304C19.8224 4.54309 19.4808 4.75 19.1085 4.75H4.92857C2.20246 4.75 0 6.87266 0 9.5C0 12.1273 2.20246 14.25 4.92857 14.25H64.0714C66.7975 14.25 69 12.1273 69 9.5C69 6.87266 66.7975 4.75 64.0714 4.75H49.8915C49.5192 4.75 49.1776 4.54309 49.0052 4.21305L48.1768 2.62734C47.3451 1.00938 45.6355 0 43.7719 0H25.2281C23.3645 0 21.6549 1.00938 20.8232 2.62734ZM64.0023 20.0648C64.0397 19.4882 63.5822 19 63.0044 19H5.99556C5.4178 19 4.96025 19.4882 4.99766 20.0648L8.19375 69.3203C8.44018 73.0758 11.6746 76 15.5712 76H53.4288C57.3254 76 60.5598 73.0758 60.8062 69.3203L64.0023 20.0648Z" />
        </g>
        <defs>
          <clipPath id={lidClip}>
            <rect height="14" width="69" />
          </clipPath>
        </defs>
      </svg>
      <svg
        aria-hidden="true"
        fill="none"
        viewBox="0 0 69 57"
        className={styles.icon}
      >
        <g clipPath={`url(#${binClip})`}>
          <path d="M20.8232 -16.3727L19.9948 -14.787C19.8224 -14.4569 19.4808 -14.25 19.1085 -14.25H4.92857C2.20246 -14.25 0 -12.1273 0 -9.5C0 -6.8727 2.20246 -4.75 4.92857 -4.75H64.0714C66.7975 -4.75 69 -6.8727 69 -9.5C69 -12.1273 66.7975 -14.25 64.0714 -14.25H49.8915C49.5192 -14.25 49.1776 -14.4569 49.0052 -14.787L48.1768 -16.3727C47.3451 -17.9906 45.6355 -19 43.7719 -19H25.2281C23.3645 -19 21.6549 -17.9906 20.8232 -16.3727ZM64.0023 1.0648C64.0397 0.4882 63.5822 0 63.0044 0H5.99556C5.4178 0 4.96025 0.4882 4.99766 1.0648L8.19375 50.3203C8.44018 54.0758 11.6746 57 15.5712 57H53.4288C57.3254 57 60.5598 54.0758 60.8062 50.3203L64.0023 1.0648Z" />
        </g>
        <defs>
          <clipPath id={binClip}>
            <rect height="57" width="69" />
          </clipPath>
        </defs>
      </svg>
    </button>
  );
}
