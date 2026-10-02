import cloudinary from '../../config/cloudinary.js';

/**
 * Upload a buffer to Cloudinary.
 * @param {Buffer} buffer - The file buffer.
 * @param {string} folder - Cloudinary folder path (e.g., 'livora/products').
 * @param {string} [publicId] - Optional public ID without extension.
 * @returns {Promise<Object>} - Cloudinary upload result.
 */
export function uploadFromBuffer(buffer, folder, publicId) {
  return new Promise((resolve, reject) => {
    const options = {
      folder,
      resource_type: 'image',
    };
    if (publicId) options.public_id = publicId;
    const uploadStream = cloudinary.uploader.upload_stream(options, (error, result) => {
      if (error) return reject(error);
      resolve(result);
    });
    uploadStream.end(buffer);
  });
}

/**
 * Delete a file from Cloudinary by its public ID.
 * @param {string} publicId - The public ID of the file to delete.
 * @returns {Promise<Object>} - Cloudinary destruction result.
 */
export function deleteByPublicId(publicId) {
  return cloudinary.uploader.destroy(publicId);
}

export default {
  uploadFromBuffer,
  deleteByPublicId,
};
