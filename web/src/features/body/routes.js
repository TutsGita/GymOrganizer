// Páginas da pilha da frente C2 (corpo), registradas em app/App.jsx.
import { BodyPage } from "./screen.jsx";
import { BodyProfilePage, ScalePage } from "./scale.jsx";
import { MeasureEditor, MeasuresPage } from "./measures.jsx";
import { PhotoAddPage, PhotoComparePage, PhotoPage, PhotosPage } from "./photos.jsx";

export const BODY_PAGES = {
  body: BodyPage, scale: ScalePage, "body-profile": BodyProfilePage,
  measures: MeasuresPage, "measure-edit": MeasureEditor,
  photos: PhotosPage, "photo-add": PhotoAddPage, photo: PhotoPage, "photo-compare": PhotoComparePage
};
