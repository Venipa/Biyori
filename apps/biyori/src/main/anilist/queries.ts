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
    relationType(version: 3)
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

// Community data of one title. Every query needs the token: without it mediaList(isFollowing) answers with strangers.
const USER_FIELDS = `
user {
  id
  name
  avatar {
    medium
  }
}
`;

const REVIEW_PAGE = `
pageInfo { hasNextPage }
nodes {
  id
  summary
  score
  rating
  ratingAmount
  userRating
  siteUrl
  createdAt
  body(asHtml: true)
  ${USER_FIELDS}
}
`;

const THREAD_FIELDS = `
id
title
replyCount
viewCount
likeCount
createdAt
repliedAt
replyUser { name }
siteUrl
${USER_FIELDS}
`;

const THREAD_PAGE = `
pageInfo { hasNextPage }
threads(mediaCategoryId: $mediaId, sort: REPLIED_AT_DESC) {
  ${THREAD_FIELDS}
}
`;

const FOLLOWING_PAGE = `
pageInfo { hasNextPage }
mediaList(mediaId: $mediaId, isFollowing: true, sort: UPDATED_TIME_DESC) {
  id
  status
  progress
  score(format: POINT_100)
  ${USER_FIELDS}
}
`;

const CAST_PAGE = `
pageInfo { hasNextPage }
edges {
  role
  node { id name { full native } image { medium } }
  voiceActorRoles(sort: [RELEVANCE, ID]) {
    roleNotes
    voiceActor { id name { full native } languageV2 image { medium } }
  }
}
`;

const STAFF_PAGE = `
pageInfo { hasNextPage }
edges {
  id
  role
  node { id name { full native } image { medium } }
}
`;

export const COMMUNITY_CAST = `
query ($mediaId: Int, $page: Int, $perPage: Int) {
  Media(id: $mediaId) {
    characters(page: $page, perPage: $perPage, sort: [ROLE, RELEVANCE, ID]) {
      ${CAST_PAGE}
    }
  }
}
`;

export const COMMUNITY_STAFF = `
query ($mediaId: Int, $page: Int, $perPage: Int) {
  Media(id: $mediaId) {
    staff(page: $page, perPage: $perPage, sort: [RELEVANCE, ID]) {
      ${STAFF_PAGE}
    }
  }
}
`;

export const COMMUNITY_OVERVIEW = `
query ($mediaId: Int, $cast: Int, $staff: Int) {
  Media(id: $mediaId) {
    characters(page: 1, perPage: $cast, sort: [ROLE, RELEVANCE, ID]) {
      ${CAST_PAGE}
    }
    staff(page: 1, perPage: $staff, sort: [RELEVANCE, ID]) {
      ${STAFF_PAGE}
    }
    studios {
      edges { isMain node { id name } }
    }
    stats {
      scoreDistribution { score amount }
      statusDistribution { status amount }
    }
  }
}
`;

export const COMMUNITY_SOCIAL = `
query ($mediaId: Int, $following: Int, $reviews: Int, $threads: Int, $recommendations: Int) {
  Media(id: $mediaId) {
    reviews(page: 1, perPage: $reviews, sort: RATING_DESC) {
      ${REVIEW_PAGE}
    }
    recommendations(page: 1, perPage: $recommendations, sort: RATING_DESC) {
      nodes {
        rating
        userRating
        mediaRecommendation {
          id
          type
          format
          isAdult
          genres
          title { romaji english native }
          coverImage { extraLarge large }
        }
      }
    }
  }
  threads: Page(page: 1, perPage: $threads) {
    ${THREAD_PAGE}
  }
  following: Page(page: 1, perPage: $following) {
    ${FOLLOWING_PAGE}
  }
}
`;

export const COMMUNITY_REVIEWS = `
query ($mediaId: Int, $page: Int, $perPage: Int) {
  Media(id: $mediaId) {
    reviews(page: $page, perPage: $perPage, sort: RATING_DESC) {
      ${REVIEW_PAGE}
    }
  }
}
`;

export const COMMUNITY_THREADS = `
query ($mediaId: Int, $page: Int, $perPage: Int) {
  Page(page: $page, perPage: $perPage) {
    ${THREAD_PAGE}
  }
}
`;

export const COMMUNITY_FOLLOWING = `
query ($mediaId: Int!, $page: Int, $perPage: Int) {
  Page(page: $page, perPage: $perPage) {
    ${FOLLOWING_PAGE}
  }
}
`;

export const COMMUNITY_THREAD = `
query ($threadId: Int) {
  Thread(id: $threadId) {
    ${THREAD_FIELDS}
    isLiked
    isSubscribed
    isLocked
    html: body(asHtml: true)
  }
}
`;

/** childComments is untyped JSON that repeats this selection, aliases included. */
const COMMENT_FIELDS = `
id
likeCount
isLiked
isLocked
createdAt
siteUrl
${USER_FIELDS}
html: comment(asHtml: true)
text: comment(asHtml: false)
childComments
`;

export const COMMUNITY_COMMENTS = `
query ($threadId: Int, $page: Int, $perPage: Int) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { hasNextPage }
    threadComments(threadId: $threadId, sort: ID) {
      ${COMMENT_FIELDS}
    }
  }
}
`;

export const TOGGLE_LIKE = `
mutation ($id: Int, $type: LikeableType) {
  ToggleLikeV2(id: $id, type: $type) {
    ... on Thread { id likeCount isLiked }
    ... on ThreadComment { id likeCount isLiked }
  }
}
`;

export const TOGGLE_THREAD_SUBSCRIPTION = `
mutation ($threadId: Int, $subscribe: Boolean) {
  ToggleThreadSubscription(threadId: $threadId, subscribe: $subscribe) {
    id
    isSubscribed
  }
}
`;

export const SAVE_THREAD_COMMENT = `
mutation ($id: Int, $threadId: Int, $parentCommentId: Int, $comment: String) {
  SaveThreadComment(id: $id, threadId: $threadId, parentCommentId: $parentCommentId, comment: $comment) {
    ${COMMENT_FIELDS}
  }
}
`;

export const DELETE_THREAD_COMMENT = `
mutation ($id: Int) {
  DeleteThreadComment(id: $id) {
    deleted
  }
}
`;

export const RATE_RECOMMENDATION = `
mutation ($mediaId: Int, $id: Int, $rating: RecommendationRating) {
  SaveRecommendation(mediaId: $mediaId, mediaRecommendationId: $id, rating: $rating) {
    id
    rating
    userRating
  }
}
`;

export const RATE_REVIEW = `
mutation ($reviewId: Int, $rating: ReviewRating) {
  RateReview(reviewId: $reviewId, rating: $rating) {
    id
    rating
    ratingAmount
    userRating
  }
}
`;
