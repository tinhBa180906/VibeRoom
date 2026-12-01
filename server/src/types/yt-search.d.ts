declare module 'yt-search' {
  export interface VideoSearchResult {
    videoId: string;
    url: string;
    title: string;
    description?: string;
    image?: string;
    thumbnail?: string;
    seconds: number;
    timestamp?: string;
    isLive?: boolean;
    author?: {
      name?: string;
      url?: string;
    };
  }

  export interface SearchResult {
    videos: VideoSearchResult[];
  }

  export default function ytSearch(query: string): Promise<SearchResult>;
}
