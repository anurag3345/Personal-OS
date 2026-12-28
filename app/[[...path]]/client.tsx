'use client';

import dynamic from 'next/dynamic';

/** The app reads its data from the browser, so there is nothing to draw on the server. */
export const Client = dynamic(() => import('@/app'), { ssr: false });
