export const GET_CURRENT_USER = `
query {
  Viewer {
    id
    name
    avatar {
      large
    }
    bannerImage
    createdAt
    options {
      titleLanguage
      displayAdultContent
    }
    mediaListOptions {
      scoreFormat
    }
    statistics {
      anime {
        count
        episodesWatched
        minutesWatched
        meanScore
      }
    }
  }
}
`;

const MEDIA_FIELDS = `
id
idMal
description
episodes
duration
title {
  romaji
  english
  native
}
coverImage {
  extraLarge
  large
}
bannerImage
synonyms
type
status
season
seasonYear
startDate { year month day }
endDate { year month day }
studios { nodes { name isAnimationStudio siteUrl } }
genres
format
meanScore
averageScore
popularity
isAdult
countryOfOrigin
trailer {
  id
  site
}
nextAiringEpisode {
  episode
  airingAt
}
tags {
  name
  rank
  isMediaSpoiler
}
rankings {
  rank
  type
  allTime
}
`;

const MEDIA_LIST_FIELDS = `
id
mediaId
media {
  ${MEDIA_FIELDS}
}
status
score(format: POINT_100)
progress
repeat
notes
private
startedAt {
  year
  month
  day
}
updatedAt
completedAt {
  year
  month
  day
}
`;

export const GET_ALL_ANIMES_FROM_UID = `
query($id: Int!, $chunk: Int) {
  MediaListCollection(
    type: ANIME
    forceSingleCompletedList: true
    userId: $id
    chunk: $chunk
    perChunk: 500
  ) {
    lists {
      name
      status
      entries {
        ${MEDIA_LIST_FIELDS}
      }
    }
    hasNextChunk
  }
}
`;

/** The user's list, most recently changed first; a delta sync stops at the first entry older than its cut-off. */
export const GET_ANIMES_CHANGED = `
query($id: Int!, $page: Int) {
  Page(page: $page, perPage: 50) {
    pageInfo {
      hasNextPage
    }
    mediaList(userId: $id, type: ANIME, sort: [UPDATED_TIME_DESC]) {
      ${MEDIA_LIST_FIELDS}
    }
  }
}
`;

export const SEARCH_MEDIA = `
query ($query: String!, $page: Int) {
  Page(page: $page, perPage: 25) {
    pageInfo {
      currentPage
      hasNextPage
    }
    media(search: $query, type: ANIME, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
      id
      idMal
      description
      episodes
      title {
        romaji(stylised: true)
        english(stylised: true)
        native(stylised: true)
        userPreferred
      }
      coverImage {
        large
      }
      bannerImage
      synonyms
      type
      status
      season
      seasonYear
      studios { nodes { name isAnimationStudio } }
      genres
      format
      meanScore
      averageScore
      trailer {
        id
        site
      }
      nextAiringEpisode {
        episode
        airingAt
      }
    }
  }
}
`;

export const SEASON_MEDIA = `
query($season: MediaSeason!, $seasonYear: Int!, $page: Int) {
  Page(page: $page, perPage: 50) {
    pageInfo {
      currentPage
      hasNextPage
    }
    media(season: $season, seasonYear: $seasonYear, type: ANIME, sort: START_DATE) {
      ${MEDIA_FIELDS}
    }
  }
}
`;

const RELATION_FIELDS = `
relations {
  edges {
    relationType
    node {
      id
      type
      format
      title {
        romaji
        english
        native
      }
      coverImage {
        extraLarge
        large
      }
      episodes
      chapters
      status
    }
  }
}
`;

export const GET_MEDIA_BY_ID = `
query($id: Int) {
  Media(id: $id, type: ANIME) {
    ${MEDIA_FIELDS}
    ${RELATION_FIELDS}
  }
}
`;

/** Manga and novels (AniList files novels under MANGA); shown read-only, never stored in the anime tables. */
export const GET_MANGA_BY_ID = `
query($id: Int) {
  Media(id: $id, type: MANGA) {
    ${MEDIA_FIELDS}
    chapters
    volumes
    ${RELATION_FIELDS}
  }
}
`;

export const GET_MEDIA_LIVE = `
query($ids: [Int], $page: Int) {
  Page(page: $page, perPage: 50) {
    pageInfo {
      currentPage
      hasNextPage
    }
    media(id_in: $ids, type: ANIME) {
      id
      title {
        romaji
        english
        native
      }
      episodes
      status
      endDate {
        year
        month
        day
      }
      nextAiringEpisode {
        episode
        airingAt
      }
      ${RELATION_FIELDS}
    }
  }
}
`;

export const DELETE_MEDIA_LIST_ENTRY = `
mutation ($id: Int) {
  DeleteMediaListEntry(id: $id) {
    deleted
  }
}
`;

export const MEDIA_LIST_ENTRY_ID = `
query ($mediaId: Int, $userId: Int) {
  MediaList(mediaId: $mediaId, userId: $userId) {
    id
  }
}
`;

export const SAVE_MEDIA_LIST_ENTRY = `
mutation(
  $mediaId: Int
  $status: MediaListStatus
  $progress: Int
  $scoreRaw: Int
  $repeat: Int
  $notes: String
  $startedAt: FuzzyDateInput
  $completedAt: FuzzyDateInput
) {
  SaveMediaListEntry(
    mediaId: $mediaId
    status: $status
    progress: $progress
    scoreRaw: $scoreRaw
    repeat: $repeat
    notes: $notes
    startedAt: $startedAt
    completedAt: $completedAt
  ) {
    id
    status
    progress
    score(format: POINT_100)
    repeat
    notes
    private
    startedAt {
      year
      month
      day
    }
    completedAt {
      year
      month
      day
    }
    media {
      ${MEDIA_FIELDS}
    }
  }
}
`;
