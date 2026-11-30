"use client"

// Utility functions for creating notifications
export const createNotification = async (
  title: string,
  message: string,
  type: "info" | "success" | "warning" | "error" = "info",
  relatedId?: string,
  relatedType?: string,
) => {
  try {
    const response = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        message,
        type,
        related_id: relatedId,
        related_type: relatedType,
      }),
    })

    if (!response.ok) {
      console.error("Failed to create notification")
    }
  } catch (error) {
    console.error("Error creating notification:", error)
  }
}

// Predefined notification templates
export const NotificationTemplates = {
  predictionStarted: (modelType: string) =>
    createNotification(
      "Prediction Started",
      `Your ${modelType} prediction is now processing. You'll be notified when it's complete.`,
      "info",
    ),

  predictionCompleted: (modelType: string, predictionId: string) =>
    createNotification(
      "Prediction Completed",
      `Your ${modelType} prediction has finished successfully. View results now.`,
      "success",
      predictionId,
      "prediction",
    ),

  predictionFailed: (modelType: string, error: string) =>
    createNotification("Prediction Failed", `Your ${modelType} prediction failed: ${error}`, "error"),

  modelUploaded: (modelName: string, modelId: string) =>
    createNotification(
      "Model Uploaded",
      `Your model "${modelName}" has been uploaded successfully.`,
      "success",
      modelId,
      "model",
    ),

  modelShared: (modelName: string, userCount: number) =>
    createNotification(
      "Model Shared",
      `Your model "${modelName}" has been shared with ${userCount} user${userCount > 1 ? "s" : ""}.`,
      "info",
    ),

  trainingStarted: (modelName: string) =>
    createNotification(
      "Training Started",
      `Model training for "${modelName}" has begun. This may take several minutes.`,
      "info",
    ),

  trainingCompleted: (modelName: string, accuracy: number) =>
    createNotification(
      "Training Completed",
      `Model "${modelName}" training completed with ${accuracy}% accuracy.`,
      "success",
    ),

  systemMaintenance: () =>
    createNotification(
      "System Maintenance",
      "QSARify will undergo scheduled maintenance tonight from 2-4 AM UTC.",
      "warning",
    ),

  welcomeMessage: (userName: string) =>
    createNotification(
      "Welcome to QSARify!",
      `Hello ${userName}! Start by exploring our Data Collection and Model Bench features.`,
      "info",
    ),
}
