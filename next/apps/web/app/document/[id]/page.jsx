import ReviewDocument from "./review-document";

export default async function DocumentReviewPage({ params }) {
  const { id } = await params;
  return <ReviewDocument id={id} />;
}
