import { AppError } from '../errors/AppError.js';
import { Category, type CategoryDocument } from '../models/Category.js';
import { getPagination, getSort, type PaginationOptions } from '../utils/pagination.js';
import { createSlug } from '../utils/slug.js';
import { deleteImage } from '../utils/cloudinary.js';
import { toPlain, toPlainArray } from '../utils/toPlain.js';

interface CategoryInput {
  name: string;
  slug?: string;
  description?: string;
  imageUrl?: string;
  parentId?: string;
  isActive?: boolean;
}

export async function createCategory(input: CategoryInput): Promise<Record<string, unknown>> {
  const slug = createSlug(input.slug ?? input.name);
  if (await Category.exists({ slug })) throw AppError.conflict('Category slug already exists', 'CATEGORY_SLUG_EXISTS');
  const category = await Category.create({
    ...input,
    slug,
    image: { url: input.imageUrl ?? '' },
  });
  return toPlain(category);
}

export async function listCategories(options: PaginationOptions & { search?: string; isActive?: string }): Promise<{
  categories: Record<string, unknown>[];
  meta: Record<string, number>;
}> {
  const { page, limit, skip } = getPagination(options);
  const filter: Record<string, unknown> = {};
  if (options.search) filter.name = { $regex: options.search, $options: 'i' };
  if (options.isActive) filter.isActive = options.isActive === 'true';
  const [categories, total] = await Promise.all([
    Category.find(filter).sort(getSort(options, ['name', 'createdAt'], 'createdAt')).skip(skip).limit(limit),
    Category.countDocuments(filter),
  ]);
  return {
    categories: toPlainArray(categories),
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
  };
}

export async function getCategory(categoryId: string): Promise<Record<string, unknown>> {
  const category = await Category.findById(categoryId).lean();
  if (!category) throw AppError.notFound('Category not found', 'CATEGORY_NOT_FOUND');
  return toPlain(category as unknown as CategoryDocument);
}

export async function updateCategory(categoryId: string, input: Partial<CategoryInput>): Promise<Record<string, unknown>> {
  const category = await Category.findById(categoryId);
  if (!category) throw AppError.notFound('Category not found', 'CATEGORY_NOT_FOUND');
  if (input.slug ?? input.name) {
    const slug = createSlug(input.slug ?? input.name ?? category.name);
    if (slug !== category.slug && await Category.exists({ slug, _id: { $ne: category._id } })) {
      throw AppError.conflict('Category slug already exists', 'CATEGORY_SLUG_EXISTS');
    }
    category.slug = slug;
  }
  Object.assign(category, input);
  if (input.imageUrl) category.image = { ...category.image, url: input.imageUrl };
  await category.save();
  return toPlain(category);
}

export async function deleteCategory(categoryId: string): Promise<void> {
  const category = await Category.findById(categoryId);
  if (!category) throw AppError.notFound('Category not found', 'CATEGORY_NOT_FOUND');
  await deleteImage(category.image?.publicId);
  await category.deleteOne();
}

export async function setCategoryImage(categoryId: string, asset: { url: string; publicId: string }): Promise<Record<string, unknown>> {
  const category = await Category.findById(categoryId);
  if (!category) throw AppError.notFound('Category not found', 'CATEGORY_NOT_FOUND');
  await deleteImage(category.image?.publicId);
  category.image = { url: asset.url, publicId: asset.publicId };
  await category.save();
  return toPlain(category);
}
